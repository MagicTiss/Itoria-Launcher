<?php
// Itoria : réception des signalements de problème envoyés par le launcher (« Signaler un problème »).
//
// À déposer dans /var/www/launcherFiles/rapport/index.php (voir serveur/README.md).
// Le launcher envoie un seul POST : corps JSON compressé en gzip, déjà anonymisé chez le joueur.
// Ce fichier valide strictement, applique un filet anti-jetons, limite les envois, stocke le rapport en texte
// gzip HORS de la racine web et répond par un code court (ITO-XXXXXX) que le joueur donne sur Discord.
// Aucune route ne permet de relire un rapport par le web : la lecture se fait en SSH avec outils/rapports.php.
// Aucun secret dans ce fichier : le dépôt du launcher est public.
// PHP 7.4 ou plus, extensions zlib et json.

declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '0');
header_remove('X-Powered-By');

define('STOCKAGE', rtrim(getenv('ITORIA_RAPPORTS') ?: '/var/www/rapports-itoria', '/'));
const RETENTION_JOURS = 30;
const MAX_CORPS = 1048576;            // 1 Mio compressé
const MAX_DECOMPRESSE = 8388608;      // 8 Mio une fois décompressé
const MAX_CONTENU = 4194304;          // 4 Mio par fichier
const MAX_PAR_HEURE = 5;              // par source et par heure
const MAX_JOUR_GLOBAL = 300;          // toutes sources, sur 24 h
const QUOTA_OCTETS = 1073741824;      // 1 Gio de rapports au plus
// Adresses du proxy inverse placé devant Apache. Seulement pour elles, la vraie source est lue dans
// X-Forwarded-For (dernier élément). Laisser vide tant que ce n'est pas vérifié (voir README).
const PROXIES_DE_CONFIANCE = [];

const IDS = ['latest', 'precedent', 'plantage', 'java', 'console', 'synchro', 'infos'];
const PLATEFORMES = ['darwin', 'win32', 'linux'];
const CATEGORIES = ['joueur', 'jetons', 'chemins', 'machine', 'chat', 'ip', 'autres_joueurs', 'monde', 'email', 'encode'];
// Caractères retirés de tout texte reçu : contrôles ASCII (sauf \t et \n), contrôles C1 (dont U+009B, CSI sur
// 8 bits) et marques bidirectionnelles, qui pourraient agir sur le terminal de l'administrateur ou inverser
// l'affichage d'une ligne.
const CONTROLES = '/[\x{0000}-\x{0008}\x{000B}-\x{001F}\x{007F}-\x{009F}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u';
// 31 symboles, sans 0, O, 1, I ni L.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function repondre(int $statut, array $donnees): void
{
    http_response_code($statut);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($donnees, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function refuser(int $statut, string $erreur): void
{
    repondre($statut, ['erreur' => $erreur]);
}

// ---------------------------------------------------------------------------------------------------------
// Petits outils

function lireJson(string $chemin): array
{
    $texte = @file_get_contents($chemin);
    if ($texte === false || $texte === '') {
        return [];
    }
    $donnees = json_decode($texte, true);
    return is_array($donnees) ? $donnees : [];
}

function ecrireAtomique(string $chemin, string $contenu): bool
{
    $temporaire = $chemin . '.tmp';
    if (@file_put_contents($temporaire, $contenu) === false) {
        return false;
    }
    @chmod($temporaire, 0600);
    return @rename($temporaire, $chemin);
}

function longueur(string $texte): int
{
    return (int) preg_match_all('/./su', $texte);
}

// Chaîne UTF-8 valide d'au plus $max caractères, ou null.
function chaine($valeur, int $max, bool $vide = true): ?string
{
    if (!is_string($valeur) || preg_match('//u', $valeur) !== 1) {
        return null;
    }
    if (!$vide && $valeur === '') {
        return null;
    }
    return longueur($valeur) <= $max ? $valeur : null;
}

function invalide(): void
{
    refuser(400, 'rapport invalide');
}

// ---------------------------------------------------------------------------------------------------------
// Limites

function ipSource(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    if (in_array($ip, PROXIES_DE_CONFIANCE, true) && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $morceaux = array_map('trim', explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR']));
        $dernier = end($morceaux);
        if (is_string($dernier) && filter_var($dernier, FILTER_VALIDATE_IP) !== false) {
            $ip = $dernier;
        }
    }
    return $ip;
}

// Sel du jour (32 octets aléatoires) : l'IP n'est jamais écrite, seulement un HMAC tronqué.
function selDuJour(string $dossier): string
{
    $chemin = $dossier . '/sel-' . gmdate('Ymd');
    $sel = @file_get_contents($chemin);
    if (is_string($sel) && strlen($sel) === 32) {
        return $sel;
    }
    $sel = random_bytes(32);
    if (!ecrireAtomique($chemin, $sel)) {
        refuser(503, 'indisponible');
    }
    return $sel;
}

function verifierLimites(): void
{
    $dossier = STOCKAGE . '/limites';
    if (!is_dir($dossier) && !@mkdir($dossier, 0700, true)) {
        refuser(503, 'indisponible');
    }
    $verrou = @fopen($dossier . '/.verrou', 'c');
    if ($verrou === false || !flock($verrou, LOCK_EX)) {
        refuser(503, 'indisponible');
    }
    $maintenant = time();
    $cle = substr(hash_hmac('sha256', ipSource(), selDuJour($dossier)), 0, 16);
    $fichierHeure = $dossier . '/' . gmdate('YmdH', $maintenant) . '.json';
    $compteurs = lireJson($fichierHeure);

    if ((int) ($compteurs[$cle] ?? 0) >= MAX_PAR_HEURE) {
        refuser(429, 'trop de rapports');
    }
    $total = 0;
    for ($h = 0; $h < 24; $h++) {
        $total += (int) (lireJson($dossier . '/' . gmdate('YmdH', $maintenant - $h * 3600) . '.json')['_total'] ?? 0);
    }
    if ($total >= MAX_JOUR_GLOBAL) {
        refuser(429, 'trop de rapports');
    }
    if ((int) (lireJson($dossier . '/taille.json')['octets'] ?? 0) >= QUOTA_OCTETS) {
        refuser(503, 'indisponible');
    }
    $compteurs[$cle] = (int) ($compteurs[$cle] ?? 0) + 1;
    $compteurs['_total'] = (int) ($compteurs['_total'] ?? 0) + 1;
    if (!ecrireAtomique($fichierHeure, json_encode($compteurs))) {
        refuser(503, 'indisponible');
    }
    flock($verrou, LOCK_UN);
    fclose($verrou);
}

function ajouterTaille(int $octets): void
{
    $dossier = STOCKAGE . '/limites';
    $verrou = @fopen($dossier . '/.verrou', 'c');
    if ($verrou === false || !flock($verrou, LOCK_EX)) {
        return;
    }
    $taille = (int) (lireJson($dossier . '/taille.json')['octets'] ?? 0);
    ecrireAtomique($dossier . '/taille.json', json_encode(['octets' => $taille + $octets]));
    flock($verrou, LOCK_UN);
    fclose($verrou);
}

// ---------------------------------------------------------------------------------------------------------
// Validation stricte : tout écart donne 400, les clés inconnues sont ignorées.

function valider($donnees): array
{
    if (!is_array($donnees) || ($donnees['v'] ?? null) !== 1) {
        invalide();
    }
    $instance = chaine($donnees['instance'] ?? null, 64, false);
    if ($instance === null || preg_match("/^[\\p{L}\\p{N} _.'-]+$/u", $instance) !== 1) {
        invalide();
    }
    $launcher = chaine($donnees['launcher'] ?? null, 20);
    $plateforme = $donnees['plateforme'] ?? null;
    $arch = chaine($donnees['arch'] ?? null, 16);
    $description = chaine($donnees['description'] ?? '', 1000);
    $minecraft = chaine($donnees['minecraft'] ?? 'inconnu', 32);
    $loader = is_array($donnees['loader'] ?? null) ? $donnees['loader'] : [];
    $loaderType = chaine($loader['type'] ?? 'inconnu', 32);
    $loaderVersion = chaine($loader['version'] ?? 'inconnu', 64);
    $cree = chaine($donnees['cree'] ?? '', 40);
    if ($launcher === null || preg_match('/^[0-9A-Za-z.+-]*$/', $launcher) !== 1
        || !in_array($plateforme, PLATEFORMES, true)
        || $arch === null || preg_match('/^[A-Za-z0-9_]*$/', $arch) !== 1
        || $description === null || $minecraft === null || $loaderType === null || $loaderVersion === null || $cree === null) {
        invalide();
    }
    foreach ([$minecraft, $loaderType, $loaderVersion] as $valeur) {
        if (preg_match('/^[0-9A-Za-z._+ -]*$/', $valeur) !== 1) {
            invalide();
        }
    }

    $remplacements = [];
    $source = is_array($donnees['remplacements'] ?? null) ? $donnees['remplacements'] : [];
    foreach (CATEGORIES as $categorie) {
        $n = $source[$categorie] ?? 0;
        $remplacements[$categorie] = (is_int($n) && $n >= 0 && $n < 100000000) ? $n : 0;
    }

    $fichiers = $donnees['fichiers'] ?? null;
    if (!is_array($fichiers) || count($fichiers) < 1 || count($fichiers) > count(IDS) || array_keys($fichiers) !== range(0, count($fichiers) - 1)) {
        invalide();
    }
    $vus = [];
    $propres = [];
    foreach ($fichiers as $fichier) {
        if (!is_array($fichier)) {
            invalide();
        }
        $id = $fichier['id'] ?? null;
        if (!is_string($id) || !in_array($id, IDS, true) || isset($vus[$id])) {
            invalide();
        }
        $vus[$id] = true;
        $libelle = chaine($fichier['libelle'] ?? null, 120);
        $contenu = $fichier['contenu'] ?? null;
        if ($libelle === null || !is_string($contenu) || strlen($contenu) > MAX_CONTENU || preg_match('//u', $contenu) !== 1) {
            invalide();
        }
        $taille = $fichier['tailleOrigine'] ?? 0;
        $propres[] = [
            'id' => $id,
            'libelle' => $libelle,
            'coupe' => ($fichier['coupe'] ?? false) === true,
            'tailleOrigine' => (is_int($taille) && $taille >= 0) ? $taille : 0,
            'contenu' => $contenu,
        ];
    }

    return [
        'instance' => $instance,
        'launcher' => $launcher,
        'plateforme' => $plateforme,
        'arch' => $arch,
        'minecraft' => $minecraft,
        'loader' => $loaderType . ' ' . $loaderVersion,
        'description' => $description,
        'remplacements' => $remplacements,
        'fichiers' => $propres,
    ];
}

// ---------------------------------------------------------------------------------------------------------
// Filet serveur : défense en profondeur si une ancienne version ou un bug laissait passer un secret.

function filet(string $texte, bool &$utilise): string
{
    // Caractères de contrôle (séquences ANSI comprises) retirés : ils protègent le terminal de l'admin.
    $texte = (string) preg_replace(CONTROLES, '', $texte);
    $windows = <<<'RE'
/\b([A-Za-z]:)(\\\\|\\|\/)(Users|Documents and Settings)\2(?!<)[^\\\/\s"',\]]+/iu
RE;
    $motifs = [
        '/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/u' => '<JETON>',
        '/(--accessToken[ ,=]+)(?![<❄])[^\s,\]]+/iu' => '$1<MASQUE>',
        '/(Bearer\s+)(?!<)\S{16,}/iu' => '$1<JETON>',
        '#/Users/(?!<)[^/\s"\'\],:]+#u' => '/Users/<UTILISATEUR>',
        '#/home/(?!<)[^/\s"\'\],:]+#u' => '/home/<UTILISATEUR>',
        $windows => '$1$2$3$2<UTILISATEUR>',
        // partie locale ancrée et bornée (pas de retour arrière quadratique), domaine commençant par une lettre
        '#(?<![\w.+-])[\w.+-]{1,64}@[A-Za-z][\w-]*(?:\.[\w-]+)*\.[A-Za-z]{2,}(?![\w-]|/)#u' => '<EMAIL>',
    ];
    foreach ($motifs as $motif => $remplacement) {
        $nombre = 0;
        $resultat = preg_replace($motif, $remplacement, $texte, -1, $nombre);
        if (is_string($resultat)) {
            $texte = $resultat;
            if ($nombre > 0) {
                $utilise = true;
            }
        }
    }
    return $texte;
}

// ---------------------------------------------------------------------------------------------------------
// Stockage

function nouveauCode(): string
{
    $code = 'ITO-';
    for ($i = 0; $i < 6; $i++) {
        $code .= ALPHABET[random_int(0, strlen(ALPHABET) - 1)];
    }
    return $code;
}

function ajouterIndex(array $ligne): void
{
    $flux = @fopen(STOCKAGE . '/index.jsonl', 'ab');
    if ($flux === false) {
        return;
    }
    if (flock($flux, LOCK_EX)) {
        fwrite($flux, json_encode($ligne, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n");
        fflush($flux);
        flock($flux, LOCK_UN);
    }
    fclose($flux);
}

// Purge opportuniste, au plus une fois par heure : pas besoin de cron.
function purger(): void
{
    $marque = STOCKAGE . '/.purge';
    if (is_file($marque) && filemtime($marque) > time() - 3600) {
        return;
    }
    // limites/ peut manquer (dépôt incomplet, suppression à la main) : sans lui, le verrou échouerait et la
    // rétention de 30 jours ne serait plus appliquée, sans aucun message.
    if (!is_dir(STOCKAGE . '/limites') && !@mkdir(STOCKAGE . '/limites', 0700, true)) {
        error_log('rapports Itoria : dossier limites/ impossible à créer, purge non faite');
        return;
    }
    $verrou = @fopen(STOCKAGE . '/limites/.verrou-purge', 'c');
    if ($verrou === false || !flock($verrou, LOCK_EX | LOCK_NB)) {
        return;
    }
    @touch($marque);
    $limite = time() - RETENTION_JOURS * 86400;
    $taille = 0;
    foreach (glob(STOCKAGE . '/ITO-*.txt.gz') ?: [] as $fichier) {
        clearstatcache(true, $fichier);
        if (filemtime($fichier) < $limite) {
            @unlink($fichier);
        } else {
            $taille += (int) filesize($fichier);
        }
    }
    foreach (glob(STOCKAGE . '/*.tmp') ?: [] as $fichier) {
        if (filemtime($fichier) < time() - 86400) {
            @unlink($fichier);
        }
    }
    // index.jsonl réécrit sans les rapports supprimés.
    $index = STOCKAGE . '/index.jsonl';
    $flux = @fopen($index, 'c+');
    if ($flux !== false && flock($flux, LOCK_EX)) {
        $garde = '';
        while (($ligne = fgets($flux)) !== false) {
            $donnees = json_decode($ligne, true);
            if (is_array($donnees) && is_string($donnees['code'] ?? null) && is_file(STOCKAGE . '/' . basename($donnees['code']) . '.txt.gz')) {
                $garde .= rtrim($ligne, "\n") . "\n";
            }
        }
        ftruncate($flux, 0);
        rewind($flux);
        fwrite($flux, $garde);
        fflush($flux);
        flock($flux, LOCK_UN);
        fclose($flux);
    }
    // limites/ : compteurs horaires et sels de plus de 2 jours.
    foreach (glob(STOCKAGE . '/limites/*') ?: [] as $fichier) {
        $nom = basename($fichier);
        if ($nom === 'taille.json' || $nom[0] === '.') {
            continue;
        }
        if (filemtime($fichier) < time() - 2 * 86400) {
            @unlink($fichier);
        }
    }
    $verrouLimites = @fopen(STOCKAGE . '/limites/.verrou', 'c');
    if ($verrouLimites !== false && flock($verrouLimites, LOCK_EX)) {
        ecrireAtomique(STOCKAGE . '/limites/taille.json', json_encode(['octets' => $taille]));
        flock($verrouLimites, LOCK_UN);
        fclose($verrouLimites);
    }
    flock($verrou, LOCK_UN);
    fclose($verrou);
}

// ---------------------------------------------------------------------------------------------------------
// Requête

// Purge à CHAQUE requête (refusée, GET compris), au plus une fois par heure grâce au marqueur .purge : la
// rétention de 30 jours ne dépend pas de l'arrivée d'un nouveau rapport, et un quota atteint se libère seul
// quand les rapports les plus anciens expirent (sans cela, le 503 du quota empêcherait toute purge).
if (is_dir(STOCKAGE) && is_writable(STOCKAGE)) {
    purger();
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    refuser(405, 'methode non permise');
}
$type = strtolower(trim(explode(';', (string) ($_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? ''))[0]));
if ($type !== 'application/gzip' || (string) ($_SERVER['HTTP_X_ITORIA_RAPPORT'] ?? '') !== '1') {
    refuser(415, 'type non pris en charge');
}
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_CORPS) {
    refuser(413, 'trop gros');
}
if (!is_dir(STOCKAGE) || !is_writable(STOCKAGE)) {
    refuser(503, 'indisponible');
}
$flux = fopen('php://input', 'rb');
$brut = $flux === false ? false : stream_get_contents($flux, MAX_CORPS + 1);
if ($flux !== false) {
    fclose($flux);
}
if (!is_string($brut) || $brut === '') {
    invalide();
}
if (strlen($brut) > MAX_CORPS) {
    refuser(413, 'trop gros');
}

verifierLimites();

$json = @gzdecode($brut, MAX_DECOMPRESSE);
if (!is_string($json)) {
    invalide();
}
$rapport = valider(json_decode($json, true, 16));
unset($brut, $json);

$filetUtilise = false;
$description = filet($rapport['description'], $filetUtilise);
foreach ($rapport['fichiers'] as $i => $fichier) {
    $rapport['fichiers'][$i]['contenu'] = filet($fichier['contenu'], $filetUtilise);
    $rapport['fichiers'][$i]['libelle'] = filet($fichier['libelle'], $filetUtilise);
}

umask(0077);
$recu = gmdate('c');
$expire = gmdate('Y-m-d', time() + RETENTION_JOURS * 86400);
$code = null;
for ($essai = 0; $essai < 5; $essai++) {
    $candidat = nouveauCode();
    $reserve = @fopen(STOCKAGE . '/' . $candidat . '.txt.gz', 'xb');
    if ($reserve !== false) {
        fclose($reserve);
        $code = $candidat;
        break;
    }
}
if ($code === null) {
    refuser(503, 'indisponible');
}
$final = STOCKAGE . '/' . $code . '.txt.gz';

$remplacements = [];
foreach ($rapport['remplacements'] as $categorie => $n) {
    $remplacements[] = $categorie . '=' . $n;
}
$plantage = false;
$noms = [];
foreach ($rapport['fichiers'] as $fichier) {
    $noms[] = $fichier['id'];
    if ($fichier['id'] === 'plantage' || $fichier['id'] === 'java') {
        $plantage = true;
    }
}
$texte = 'Rapport ' . $code . "\n"
    . 'Reçu : ' . $recu . "\n"
    . 'Expire : ' . $expire . "\n"
    . 'Launcher : ' . $rapport['launcher'] . ' | ' . $rapport['plateforme'] . ' ' . $rapport['arch'] . "\n"
    . 'Instance : ' . $rapport['instance'] . ' (' . $rapport['loader'] . ', Minecraft ' . $rapport['minecraft'] . ")\n"
    . 'Description : ' . ($description === '' ? '(aucune)' : $description) . "\n"
    . 'Remplacements : ' . implode(', ', $remplacements) . "\n"
    . 'Filet serveur : ' . ($filetUtilise ? 'oui' : 'non') . "\n"
    . 'Fichiers : ' . implode(', ', $noms) . "\n";
foreach ($rapport['fichiers'] as $fichier) {
    $texte .= "\n===== " . $fichier['libelle'] . ' (' . $fichier['id'] . ', coupé : ' . ($fichier['coupe'] ? 'oui' : 'non')
        . ', taille d\'origine : ' . $fichier['tailleOrigine'] . " octets) =====\n" . $fichier['contenu'] . "\n";
}

$compresse = gzencode($texte, 6);
if ($compresse === false || !ecrireAtomique($final, $compresse)) {
    @unlink($final);
    refuser(503, 'indisponible');
}
@chmod($final, 0600);
ajouterTaille(strlen($compresse));
ajouterIndex([
    'code' => $code,
    'recu' => $recu,
    'instance' => $rapport['instance'],
    'launcher' => $rapport['launcher'],
    'plateforme' => $rapport['plateforme'],
    'taille' => strlen($compresse),
    'plantage' => $plantage ? 'oui' : 'non',
]);

repondre(201, ['code' => $code, 'expire' => $expire]);
