<?php
// Itoria : lecture des signalements de problème, en ligne de commande seulement (SSH).
//
// À déposer HORS de la racine web (par exemple /var/www/rapports-itoria-outils/ ou le dossier personnel),
// puis lancer avec l'utilisateur du serveur web, propriétaire des rapports :
//   sudo -u www-data php rapports.php                              30 derniers rapports
//   sudo -u www-data php rapports.php --origine auto-plantage      30 derniers rapports de cette origine
//                                                                  (manuel, auto-plantage, auto-partie, ou auto pour les deux)
//   sudo -u www-data php rapports.php ITO-K7MQ3P                   résumé automatique puis texte complet
//   sudo -u www-data php rapports.php k7mq3p --extraire <dossier>  écrit <dossier>/ITO-K7MQ3P.txt (droits 0600)
//   sudo -u www-data php rapports.php ITO-K7MQ3P --supprimer       demande d'effacement (confirmation demandée)
//   sudo -u www-data php rapports.php --purger                     supprime les rapports de plus de 30 jours (cron)
// Chaque commande purge d'abord les rapports périmés : un rapport de plus de 30 jours n'est jamais affiché.
// Variable ITORIA_RAPPORTS : dossier des rapports (par défaut /var/www/rapports-itoria).

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

// Tout fichier créé par l'outil (copie extraite, index réécrit) n'est lisible que par son propriétaire.
umask(0077);

define('STOCKAGE', rtrim(getenv('ITORIA_RAPPORTS') ?: '/var/www/rapports-itoria', '/'));
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const RETENTION_JOURS = 30;
// Origine d'un rapport : fenêtre « Signaler un problème », ou envoi automatique accepté par le joueur.
const ORIGINES = ['manuel', 'auto-plantage', 'auto-partie'];
// Contrôles ASCII (sauf \t et \n), contrôles C1 (dont U+009B, CSI sur 8 bits) et marques bidirectionnelles.
const CONTROLES = '/[\x{0000}-\x{0008}\x{000B}-\x{001F}\x{007F}-\x{009F}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u';

function sortir(string $message, int $code = 1): void
{
    fwrite($code === 0 ? STDOUT : STDERR, $message . "\n");
    exit($code);
}

// Un rapport vient de l'extérieur : aucune séquence de contrôle ne doit atteindre le terminal.
function propre(string $texte): string
{
    $resultat = preg_replace(CONTROLES, '', $texte);
    return is_string($resultat) ? $resultat : (string) preg_replace('/[^\x09\x0A\x20-\x7E]/', '?', $texte);
}

// « ito-k7mq3p », « k7mq3p », « ITO K7M Q3P » → « ITO-K7MQ3P », ou null.
function normaliserCode(string $saisie): ?string
{
    $brut = strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', $saisie));
    if (strlen($brut) === 9 && substr($brut, 0, 3) === 'ITO') {
        $brut = substr($brut, 3);
    }
    if (strlen($brut) !== 6 || strspn($brut, ALPHABET) !== 6) {
        return null;
    }
    return 'ITO-' . $brut;
}

function limiteRetention(): int
{
    return time() - RETENTION_JOURS * 86400;
}

// index.jsonl réécrit en ne gardant que les rapports encore présents sur le disque.
function reecrireIndex(): void
{
    $flux = @fopen(STOCKAGE . '/index.jsonl', 'c+');
    if ($flux === false) {
        return;
    }
    if (flock($flux, LOCK_EX)) {
        $garde = '';
        while (($ligne = fgets($flux)) !== false) {
            $d = json_decode($ligne, true);
            if (is_array($d) && is_string($d['code'] ?? null) && is_file(STOCKAGE . '/' . basename($d['code']) . '.txt.gz')) {
                $garde .= rtrim($ligne, "\n") . "\n";
            }
        }
        ftruncate($flux, 0);
        rewind($flux);
        fwrite($flux, $garde);
        fflush($flux);
        flock($flux, LOCK_UN);
    }
    fclose($flux);
}

// limites/taille.json recalculé : le quota du point d'envoi suit les suppressions faites ici.
function recalculerTaille(): void
{
    $dossier = STOCKAGE . '/limites';
    if (!is_dir($dossier)) {
        return;
    }
    $taille = 0;
    foreach (glob(STOCKAGE . '/ITO-*.txt.gz') ?: [] as $fichier) {
        clearstatcache(true, $fichier);
        $taille += (int) @filesize($fichier);
    }
    $verrou = @fopen($dossier . '/.verrou', 'c');
    if ($verrou === false || !flock($verrou, LOCK_EX)) {
        return;
    }
    $temporaire = $dossier . '/taille.json.tmp';
    if (@file_put_contents($temporaire, json_encode(['octets' => $taille])) !== false) {
        @rename($temporaire, $dossier . '/taille.json');
    }
    flock($verrou, LOCK_UN);
    fclose($verrou);
}

// Supprime les rapports de plus de 30 jours. Lancée avant chaque commande, et seule avec --purger (cron).
function purgerPerimes(): int
{
    $supprimes = 0;
    foreach (glob(STOCKAGE . '/ITO-*.txt.gz') ?: [] as $fichier) {
        clearstatcache(true, $fichier);
        if (filemtime($fichier) < limiteRetention() && @unlink($fichier)) {
            $supprimes++;
        }
    }
    if ($supprimes > 0) {
        reecrireIndex();
        recalculerTaille();
    }
    return $supprimes;
}

function lireRapport(string $code): string
{
    $chemin = STOCKAGE . '/' . $code . '.txt.gz';
    clearstatcache(true, $chemin);
    // Périmé mais pas supprimé (droits insuffisants) : jamais affiché.
    if (!is_file($chemin) || filemtime($chemin) < limiteRetention()) {
        sortir("Rapport introuvable : $code (supprimé après 30 jours, ou code mal recopié).");
    }
    $texte = @gzdecode((string) file_get_contents($chemin));
    if (!is_string($texte)) {
        sortir("Rapport illisible : $code.");
    }
    return propre($texte);
}

// Origine écrite dans l'index ; absente pour les rapports d'avant l'envoi automatique, tous manuels.
function origineDe(array $d): string
{
    $origine = $d['origine'] ?? 'manuel';
    return is_string($origine) && in_array($origine, ORIGINES, true) ? $origine : 'manuel';
}

// $filtre : null (tout), une valeur de ORIGINES, ou « auto » pour les deux origines automatiques.
function lister(?string $filtre = null): void
{
    $lignes = @file(STOCKAGE . '/index.jsonl', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    $rapports = [];
    foreach ($lignes ?: [] as $ligne) {
        $d = json_decode($ligne, true);
        if (!is_array($d)) {
            continue;
        }
        $origine = origineDe($d);
        if ($filtre === null || $origine === $filtre || ($filtre === 'auto' && $origine !== 'manuel')) {
            $rapports[] = $d;
        }
    }
    if (count($rapports) === 0) {
        sortir($filtre === null ? 'Aucun rapport.' : "Aucun rapport d'origine « $filtre ».", 0);
    }
    printf("%-11s %-25s %-20s %-8s %-8s %-8s %s\n", 'Code', 'Reçu', 'Instance', 'Launcher', 'Système', 'Plantage', 'Origine');
    foreach (array_slice($rapports, -30) as $d) {
        $code = (string) ($d['code'] ?? '?');
        $fichier = STOCKAGE . '/' . basename($code) . '.txt.gz';
        $existe = !is_file($fichier) ? ' (supprimé)' : (filemtime($fichier) < limiteRetention() ? ' (périmé, illisible)' : '');
        printf("%-11s %-25s %-20s %-8s %-8s %-8s %s%s\n", propre($code), propre((string) ($d['recu'] ?? '')), propre((string) ($d['instance'] ?? '')),
            propre((string) ($d['launcher'] ?? '')), propre((string) ($d['plateforme'] ?? '')), propre((string) ($d['plantage'] ?? '')), origineDe($d), $existe);
    }
}

// Résumé automatique : ce qu'on regarde d'abord pour un bug de modpack.
function resume(string $texte): string
{
    $lignes = explode("\n", $texte);
    $section = null;
    $sortie = [];
    $descriptionPlantage = null;
    $exception = null;
    $suspects = [];
    $frame = [];
    $niveaux = ['ERROR' => 0, 'FATAL' => 0, 'WARN' => 0];
    $erreurs = [];
    $vues = [];
    $mods = [];
    // Rapport d'avant l'envoi automatique : pas de ligne « Origine », il est manuel.
    $origine = 'manuel';
    foreach ($lignes as $i => $ligne) {
        if ($section === null && preg_match('/^Origine : (manuel|auto-plantage|auto-partie)$/', $ligne, $m)) {
            $origine = $m[1];
            continue;
        }
        if (preg_match('/^===== .* \((latest|precedent|plantage|java|console|synchro|infos), coupé/u', $ligne, $m)) {
            $section = $m[1];
            continue;
        }
        if ($section === null || $section === 'infos') {
            if ($section === 'infos' && preg_match('/^(.+) \| (.+) \| (ajoute|modifie|manquant|desactive)$/u', $ligne, $m)) {
                $mods[] = $m[3] . ' : ' . $m[1];
            }
            continue;
        }
        if ($section === 'plantage') {
            if ($descriptionPlantage === null && strpos($ligne, 'Description:') === 0) {
                $descriptionPlantage = $ligne;
            } elseif ($descriptionPlantage !== null && $exception === null && preg_match('/(Exception|Error)\b/', $ligne)) {
                $exception = trim($ligne);
            }
            if ((strpos($ligne, 'Suspected Mod') !== false || strpos($ligne, 'Mod File:') !== false) && count($suspects) < 10) {
                $suspects[] = trim($ligne);
            }
        }
        if ($section === 'java' && strpos($ligne, 'Problematic frame') !== false) {
            $frame[] = trim($ligne);
            if (isset($lignes[$i + 1])) {
                $frame[] = trim($lignes[$i + 1]);
            }
        }
        foreach (array_keys($niveaux) as $niveau) {
            if (strpos($ligne, '/' . $niveau . ']') !== false) {
                $niveaux[$niveau]++;
            }
        }
        if (count($erreurs) < 15 && preg_match('/ERROR|FATAL|Exception|Caused by|Missing or unsupported mandatory dependencies|Mixin apply failed/', $ligne)) {
            $cle = trim((string) preg_replace('/^\[[^\]]*\]\s*/', '', $ligne));
            if (!isset($vues[$cle])) {
                $vues[$cle] = true;
                $erreurs[] = sprintf('  l.%d : %s', $i + 1, mb_substr_simple($ligne, 300));
            }
        }
    }
    $sortie[] = '===== Résumé automatique =====';
    $libelles = [
        'manuel' => 'manuel (fenêtre « Signaler un problème »)',
        'auto-plantage' => 'auto-plantage (envoi automatique après un plantage)',
        'auto-partie' => 'auto-partie (envoi automatique après une partie sans plantage)',
    ];
    $sortie[] = 'Origine : ' . $libelles[$origine];
    if ($descriptionPlantage !== null) {
        $sortie[] = 'Plantage : ' . $descriptionPlantage;
    }
    if ($exception !== null) {
        $sortie[] = 'Première exception : ' . $exception;
    }
    foreach ($suspects as $ligne) {
        $sortie[] = $ligne;
    }
    if ($frame) {
        $sortie[] = 'Java : ' . implode(' ', $frame);
    }
    $sortie[] = sprintf('Niveaux : ERROR ×%d, FATAL ×%d, WARN ×%d', $niveaux['ERROR'], $niveaux['FATAL'], $niveaux['WARN']);
    if ($erreurs) {
        $sortie[] = 'Premières erreurs :';
        foreach ($erreurs as $ligne) {
            $sortie[] = $ligne;
        }
    }
    $sortie[] = $mods ? "Mods hors modpack :\n  " . implode("\n  ", $mods) : 'Mods hors modpack : aucun (ou statuts inconnus)';
    return implode("\n", $sortie) . "\n";
}

// Coupe sans casser un caractère UTF-8 (mbstring n'est pas toujours installé).
function mb_substr_simple(string $texte, int $max): string
{
    if (strlen($texte) <= $max) {
        return $texte;
    }
    preg_match('/^.{0,' . $max . '}/su', $texte, $m);
    return ($m[0] ?? '') . '…';
}

function supprimer(string $code, bool $confirme): void
{
    $chemin = STOCKAGE . '/' . $code . '.txt.gz';
    if (!is_file($chemin)) {
        sortir("Rapport introuvable : $code.");
    }
    if (!$confirme) {
        fwrite(STDOUT, "Supprimer définitivement $code ? (o/N) ");
        $reponse = strtolower(trim((string) fgets(STDIN)));
        if ($reponse !== 'o' && $reponse !== 'oui') {
            sortir('Rien n\'a été supprimé.', 0);
        }
    }
    if (!@unlink($chemin)) {
        sortir("Suppression impossible : $code (droits ?).");
    }
    reecrireIndex();
    recalculerTaille();
    sortir("Rapport $code supprimé. Pensez aussi aux copies extraites éventuelles.", 0);
}

$arguments = array_slice($argv, 1);
$purges = purgerPerimes();
if (($arguments[0] ?? null) === '--purger') {
    sortir("Rapports périmés supprimés : $purges.", 0);
}
if (count($arguments) === 0) {
    lister();
    exit(0);
}
if ($arguments[0] === '--origine') {
    $filtre = $arguments[1] ?? '';
    if ($filtre !== 'auto' && !in_array($filtre, ORIGINES, true)) {
        sortir('Origine attendue : manuel, auto-plantage, auto-partie ou auto (les deux origines automatiques).');
    }
    lister($filtre);
    exit(0);
}
$code = normaliserCode($arguments[0]);
if ($code === null) {
    sortir("Code invalide. Exemple : php rapports.php ITO-K7MQ3P");
}
$options = array_slice($arguments, 1);
if (in_array('--supprimer', $options, true)) {
    supprimer($code, in_array('--oui', $options, true));
}
$position = array_search('--extraire', $options, true);
if ($position !== false) {
    $dossier = $options[$position + 1] ?? '';
    if ($dossier === '' || !is_dir($dossier)) {
        sortir('Dossier de destination introuvable.');
    }
    $cible = rtrim($dossier, '/') . '/' . $code . '.txt';
    $texte = lireRapport($code);
    $flux = @fopen($cible, 'xb');
    if ($flux === false) {
        sortir("Fichier déjà présent ou dossier non inscriptible : $cible");
    }
    @chmod($cible, 0600);
    fwrite($flux, $texte);
    fclose($flux);
    sortir("Rapport écrit dans $cible (droits 0600). Supprimez cette copie après lecture : elle n'est pas couverte par la purge de 30 jours.", 0);
}
$texte = lireRapport($code);
echo resume($texte), "\n", $texte;
