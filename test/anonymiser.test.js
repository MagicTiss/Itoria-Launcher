// Tests de utils/anonymiser.js : anonymisation des journaux avant un signalement de problème.
// Fixtures SYNTHÉTIQUES seulement (pseudo « Joueur_Test », /Users/alice, C:\Users\Jean Dupont, faux jetons) :
// le dépôt est public, aucun vrai journal n'y entre.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { creerContexte, anonymiser, restes, regleJava, CATEGORIES } = require('../src/assets/js/utils/anonymiser.js')
const { decoder } = require('../src/assets/js/utils/rapport.js')

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJqb3VldXItdGVzdCJ9.Zm9yZ2VkLXNpZ25hdHVyZS0xMjM0NTY3ODk'
const UUID = '0123456789abcdef0123456789abcdef'
const UUID_TIRETS = '01234567-89ab-cdef-0123-456789abcdef'
const CLIENT_TOKEN = '9f8e7d6c-5b4a-4321-8765-0fedcba98765'
const XUID = '2535412345678901'

const COMPTE = {
    ID: 1, name: 'Joueur_Test', uuid: UUID, access_token: JWT,
    refresh_token: 'M.C123_BAY.0.U.-Rafraichissement!Faux*Jeton$123', client_token: CLIENT_TOKEN,
    xboxAccount: { xuid: XUID, gamertag: 'GamerTest42', ageGroup: 'Adult' }, meta: { type: 'Xbox' }
}
const COMPTE2 = { ID: 2, name: 'Second_Compte', uuid: 'fedcba9876543210fedcba9876543210', access_token: 'jeton-du-second-compte-0123456789', meta: { type: 'Xbox' } }

const MAC = '/Users/alice/Library/Application Support'
function contexteMac(extra = {}) {
    return creerContexte({
        comptes: [COMPTE2, COMPTE], idActif: 1,
        homedir: '/Users/alice', appData: MAC, dossierDonnees: `${MAC}/Itoria`, dossierInstance: `${MAC}/Itoria/instances/Itoria`,
        utilisateurs: ['alice'], machines: ['Alice-MacBook-Pro.local'],
        serveursAutorises: ['launcher.magictiss.com', '203.0.113.7'], domainesAutorises: ['magictiss.com'],
        ...extra
    })
}
const WIN = 'C:\\Users\\Jean Dupont\\AppData\\Roaming'
function contexteWindows(extra = {}) {
    return creerContexte({
        comptes: [COMPTE], idActif: 1,
        homedir: 'C:\\Users\\Jean Dupont', appData: WIN, dossierDonnees: `${WIN}\\.Itoria`, dossierInstance: `${WIN}\\.Itoria\\instances\\Itoria`,
        utilisateurs: ['Jean Dupont'], machines: ['DESKTOP-AB12CD'], domainesAutorises: ['magictiss.com'],
        ...extra
    })
}

const anon = (texte, ctx = contexteMac(), type = 'latest') => anonymiser(texte, ctx, { type }).texte
const SECRETS = ['Joueur_Test', 'alice', UUID, UUID_TIRETS, XUID, CLIENT_TOKEN, JWT, 'GamerTest42', 'Alice-MacBook-Pro']
function sansSecret(texte, secrets = SECRETS) {
    for (let secret of secrets) assert.ok(!texte.toLowerCase().includes(secret.toLowerCase()), `valeur connue restée (${secrets.indexOf(secret)})`)
}

const FORGE = `[22:04:29] [main/INFO] [cpw.mods.modlauncher.Launcher/MODLAUNCHER]: ModLauncher running: args [--username, Joueur_Test, --version, 1.20.1, --gameDir, ${MAC}/Itoria/instances/Itoria, --assetsDir, ${MAC}/Itoria/assets, --assetIndex, 5, --uuid, ${UUID}, --accessToken, ❄❄❄❄❄❄❄❄, --clientId, ${CLIENT_TOKEN}, --xuid, ${XUID}, --userType, msa, --versionType, release, --launchTarget, forgeclient, --fml.forgeVersion, 47.3.0, --fml.mcVersion, 1.20.1]`

test('1. Forge : ligne d\'arguments de ModLauncher', () => {
    let sortie = anon(FORGE)
    sansSecret(sortie)
    assert.match(sortie, /--fml\.forgeVersion, 47\.3\.0/)
    assert.match(sortie, /--userType, msa/)
    assert.match(sortie, /--gameDir, <INSTANCE>,/)
    assert.match(sortie, /--assetsDir, <DONNEES>\/assets/)
    assert.deepEqual(restes(sortie, contexteMac()), [])
})

test('2. NeoForge : jeton en clair, et --xuid égal au jeton pour un compte sans xboxAccount', () => {
    let compte = { ID: 1, name: 'Joueur_Test', uuid: UUID, access_token: JWT, client_token: CLIENT_TOKEN, meta: { type: 'Xbox' } }
    let ctx = creerContexte({ comptes: [compte], idActif: 1, homedir: '/Users/alice' })
    let ligne = `[23:28:04] [main/INFO]: ModLauncher running: args [--username, Joueur_Test, --version, neoforge-21.1.232, --accessToken, ${JWT}, --xuid, ${JWT}, --userType, msa]\n`
        + `[23:28:05] [main/DEBUG]: jeton recopié par un mod : ${JWT} et un ancien eyJhbGciOiJSUzI1NiJ9.eyJleHAiOjEyMzQ1Njc4OTB9.YW5jaWVuLWpldG9uLWV4cGlyZQ`
    let sortie = anonymiser(ligne, ctx, { type: 'latest' }).texte
    assert.ok(!sortie.includes('eyJ'))
    assert.match(sortie, /--accessToken, <JETON>/)
    assert.match(sortie, /--xuid, <JETON>/)
    assert.match(sortie, /neoforge-21\.1\.232/)
    assert.deepEqual(restes(sortie, ctx), [])
})

test('3. Ligne « Launching with arguments » de la lib (????????) et --clientId en clair', () => {
    let ligne = 'Launching with arguments -Xms1024M -Xmx4096M -cp libraries/a.jar net.minecraft.client.main.Main --username Joueur_Test --version 1.20.1 '
        + `--uuid ???????? --accessToken ???????? --clientId ${CLIENT_TOKEN} --xuid ???????? --userType msa`
    let sortie = anon(ligne, contexteMac(), 'console')
    sansSecret(sortie)
    assert.match(sortie, /--accessToken <MASQUE>/)
    assert.match(sortie, /--clientId <JETON>/)
    assert.match(sortie, /--userType msa/)
    // un client_token inconnu de la base est masqué par la règle des arguments
    assert.match(anon('--clientId 11111111-2222-3333-4444-555555555555 --x', contexteMac(), 'console'), /--clientId <MASQUE> --x/)
})

test('4. Fabric sans ligne d\'arguments : seuls chemins et pseudo changent', () => {
    let texte = [
        '[21:14:03] [main/INFO]: Loading Minecraft 1.21.1 with Fabric Loader 0.16.9',
        '[21:14:03] [main/INFO]: Loading 212 mods:',
        '\t- cobblemon 1.6.1+1.21.1',
        `[21:14:05] [main/WARN]: Mod file ${MAC}/Itoria/instances/Survie Cobblemon/mods/x.jar is old`,
        '[21:14:09] [Render thread/INFO]: Setting user: Joueur_Test'
    ].join('\n')
    let sortie = anon(texte)
    let lignes = sortie.split('\n')
    assert.equal(lignes[0], '[21:14:03] [main/INFO]: Loading Minecraft 1.21.1 with Fabric Loader 0.16.9')
    assert.equal(lignes[2], '\t- cobblemon 1.6.1+1.21.1')
    assert.equal(lignes[3], '[21:14:05] [main/WARN]: Mod file <DONNEES>/instances/Survie Cobblemon/mods/x.jar is old')
    assert.equal(lignes[4], '[21:14:09] [Render thread/INFO]: Setting user: <JOUEUR>')
})

test('5. Pseudos : casse, bornes, deux comptes, pseudo trop court, pseudo « JOUEUR »', () => {
    assert.equal(anon('Setting user: Joueur_Test'), 'Setting user: <JOUEUR>')
    assert.equal(anon('joueur_test joined the game'), '<JOUEUR> joined the game')
    assert.equal(anon('Joueur_Testeur est un autre'), 'Joueur_Testeur est un autre')
    assert.equal(anon('Second_Compte puis Joueur_Test puis GamerTest42'), '<JOUEUR_2> puis <JOUEUR> puis <JOUEUR>')
    let court = creerContexte({ comptes: [{ name: 'Al', uuid: UUID }] })
    assert.equal(anonymiser('Al est là', court).texte, 'Al est là')
    let joueur = creerContexte({ comptes: [{ name: 'JOUEUR' }] })
    let une = anonymiser('Setting user: JOUEUR, puis joueur rejoint', joueur).texte
    assert.equal(une, 'Setting user: <JOUEUR>, puis <JOUEUR> rejoint')
    assert.equal(anonymiser(une, joueur).texte, une)
    // entre chevrons et après un code couleur § : remplacé
    assert.equal(anon('x <Joueur_Test>'), 'x <<JOUEUR>>')
    assert.equal(anon('Title: §6Joueur_Test§r'), 'Title: §6<JOUEUR>§r')
    assert.equal(anon('tab: §aJoueur_Test'), 'tab: §a<JOUEUR>')
    assert.equal(anon('x6Joueur_Test'), 'x6Joueur_Test')
    // pseudo égal au mot d'une étiquette : l'étiquette n'est jamais réécrite, le pseudo seul l'est
    for (let nom of ['Masque', 'UUID', 'Instance']) {
        let ctx = creerContexte({ comptes: [{ name: nom }] })
        let sortie = anonymiser(`<MASQUE> <UUID-1> <INSTANCE>/x ${nom} <${nom}>`, ctx).texte
        assert.equal(sortie, `<MASQUE> <UUID-1> <INSTANCE>/x <JOUEUR> <<JOUEUR>>`)
        assert.equal(anonymiser(sortie, ctx).texte, sortie)
        assert.deepEqual(restes(sortie, ctx), [])
    }
})

test('6. UUID : celui du joueur sous toutes ses formes, alias stables pour les autres, hachages gardés', () => {
    let ctx = contexteMac()
    let texte = `${UUID} ${UUID_TIRETS} ${UUID_TIRETS.toUpperCase()} ${UUID.toUpperCase()}`
    assert.equal(anonymiser(texte, ctx).texte, '<UUID_JOUEUR> <UUID_JOUEUR> <UUID_JOUEUR> <UUID_JOUEUR>')
    let a = 'aaaaaaaa-1111-2222-3333-444444444444'
    let b = 'BBBBBBBB-5555-6666-7777-888888888888'
    let sortie = anonymiser(`${a} ${b} ${a.toUpperCase()} ${b.toLowerCase()}`, ctx).texte
    assert.equal(sortie, '<UUID-1> <UUID-2> <UUID-1> <UUID-2>')
    // même contexte = même rapport : la numérotation continue
    assert.equal(anonymiser(`plus tard ${b}`, ctx).texte, 'plus tard <UUID-2>')
    let hachage = '5d41402abc4b2a76b9719d911017c592'
    assert.equal(anonymiser(`sha ${hachage}`, ctx).texte, `sha ${hachage}`)
})

test('7. Chemins macOS, Linux et Windows sous toutes leurs formes', () => {
    let mac = contexteMac()
    assert.equal(anon('/Users/alice/Desktop/a.txt', mac), '<DOSSIER_PERSO>/Desktop/a.txt')
    assert.equal(anon('/Users/bob/Library/x', mac), '/Users/<UTILISATEUR>/Library/x')
    assert.equal(anon('/home/bob/.minecraft/x', mac), '/home/<UTILISATEUR>/.minecraft/x')
    assert.equal(anon('file:///Users/alice/Library/Application%20Support/Itoria/instances/Itoria/mods/x.jar', mac), '<INSTANCE>/mods/x.jar')

    let win = contexteWindows()
    assert.equal(anon(`${WIN}\\.Itoria\\instances\\Itoria\\logs\\latest.log`, win), '<INSTANCE>\\logs\\latest.log')
    assert.equal(anon('C:/Users/Jean Dupont/AppData/Roaming/.Itoria/instances/Itoria/mods/x.jar', win), '<INSTANCE>/mods/x.jar')
    assert.equal(anon('c:/users/jean dupont/AppData/Roaming/.Itoria/runtime', win), '<DONNEES>/runtime')
    assert.equal(anon('"C:\\\\Users\\\\Jean\\\\AppData"', win), '"C:\\\\Users\\\\<UTILISATEUR>\\\\AppData"')
    assert.equal(anon('"C:\\\\Users\\\\Jean Dupont\\\\AppData\\\\Roaming\\\\.Itoria"', win), '"<DONNEES>"')
    assert.equal(anon('file:/C:/Users/Jean%20Dupont/Documents', win), '<DOSSIER_PERSO>/Documents')
    let celine = decoder(Buffer.from('C:\\Users\\C\xe9line\\Desktop', 'latin1'))
    assert.equal(celine, 'C:\\Users\\Céline\\Desktop')
    assert.equal(anon(celine, win), 'C:\\Users\\<UTILISATEUR>\\Desktop')
    assert.equal(anon('D:\\OneDrive - Société Exemple\\Jeux', win), 'D:\\OneDrive - <ORGANISATION>\\Jeux')

    let user = creerContexte({ utilisateurs: ['user'], homedir: '/home/user' })
    assert.equal(anonymiser('--userType msa user /home/user/x', user).texte, '--userType msa user <DOSSIER_PERSO>/x')
    assert.equal(anonymiser('C:\\Users\\user\\x et userType', creerContexte({ utilisateurs: ['user'] })).texte, 'C:\\Users\\<UTILISATEUR>\\x et userType')
    // nom d'utilisateur distinctif : remplacé partout
    assert.equal(anon('connecté en tant que alice'), 'connecté en tant que <UTILISATEUR>')
})

test('8. Chat retiré, horodatage et thread gardés', () => {
    assert.equal(anon('[22:10:01] [Render thread/INFO] [minecraft/ChatComponent]: [CHAT] <Autre> salut, mon mdp est 1234'),
        '[22:10:01] [Render thread/INFO] [minecraft/ChatComponent]: [CHAT] <MESSAGE_RETIRE>')
    assert.equal(anon('[22:10:02] [Render thread/INFO]: [System] [CHAT] Autre joined the game'),
        '[22:10:02] [Render thread/INFO]: [System] [CHAT] <MESSAGE_RETIRE>')
    // serveur intégré (solo, LAN) : le chat est journalisé sans [CHAT], dans le format de chaque loader
    let cas = [
        ['[21:14:03] [Server thread/INFO] [minecraft/MinecraftServer]: <Joueur_Test> mon adresse est 12 rue X',
            '[21:14:03] [Server thread/INFO] [minecraft/MinecraftServer]: <<JOUEUR>> <MESSAGE_RETIRE>'],
        ['[21:14:04] [Server thread/INFO]: [Not Secure] <Copain42> salut Joueur_Test',
            '[21:14:04] [Server thread/INFO]: [Not Secure] <<AUTRE_JOUEUR_1>> <MESSAGE_RETIRE>'],
        ['[21:14:05] [Server thread/INFO] (Minecraft) <Copain42> coucou', '[21:14:05] [Server thread/INFO] (Minecraft) <<AUTRE_JOUEUR_1>> <MESSAGE_RETIRE>'],
        ['[21:14:06] [Server thread/INFO]: [Copain42] annonce par /say', '[21:14:06] [Server thread/INFO]: [<AUTRE_JOUEUR_1>] <MESSAGE_RETIRE>'],
        ['[21:14:07] [Server thread/INFO]: * Joueur_Test danse', '[21:14:07] [Server thread/INFO]: * <JOUEUR> <MESSAGE_RETIRE>']
    ]
    let ctx = contexteMac()
    for (let [entree, attendu] of cas) {
        let sortie = anonymiser(entree, ctx).texte
        assert.equal(sortie, attendu)
        assert.equal(anonymiser(sortie, ctx).texte, sortie)
    }
    // une ligne ordinaire du serveur intégré n'est pas coupée, même après anonymisation
    let ordinaire = '[21:14:08] [Server thread/INFO]: alice a ouvert le monde'
    let une = anonymiser(ordinaire, ctx).texte
    assert.equal(une, '[21:14:08] [Server thread/INFO]: <UTILISATEUR> a ouvert le monde')
    assert.equal(anonymiser(une, ctx).texte, une)
})

test('9. IP : contexte réseau seulement, versions de mods gardées', () => {
    let ctx = contexteMac()
    for (let garde of ['11.1.5.0', '10.1.35.0', '6.0.2.5', 'AdChimneys-1.20.1-1.0.0.4', '1.20.1', '47.2.0', '[21:14:03.123]', '127.0.0.1:25565',
        'libraries/com/ex/lib/1.2.3.4/lib-1.2.3.4.jar', '[22:04:29] [main/INFO]']) {
        assert.equal(anonymiser(garde, ctx).texte, garde)
    }
    assert.equal(anonymiser('Connecting from /192.168.1.20:25565', ctx).texte, 'Connecting from /<IP>:25565')
    assert.equal(anonymiser('Connecting to 192.168.1.20, 25565', ctx).texte, 'Connecting to <IP>, 25565')
    assert.equal(anonymiser('Connecting to autre.exemple.net, 25565', ctx).texte, 'Connecting to <SERVEUR>, 25565')
    assert.equal(anonymiser('Connecting to play.magictiss.com, 25565', ctx).texte, 'Connecting to play.magictiss.com, 25565')
    assert.equal(anonymiser('Connecting to magictiss.com, 25569', ctx).texte, 'Connecting to magictiss.com, 25569')
    assert.equal(anonymiser('server: \'203.0.113.7:25565\'', ctx).texte, 'server: \'203.0.113.7:25565\'')
    assert.equal(anonymiser('server: \'198.51.100.4:25565\'', ctx).texte, 'server: \'<IP>:25565\'')
    assert.equal(anonymiser('peer /198.51.100.4', ctx).texte, 'peer /<IP>')
    assert.equal(anonymiser('addr [2001:db8::1]:25565', ctx).texte, 'addr [<IP>]:25565')
    assert.equal(anonymiser('addr [::1]', ctx).texte, 'addr [::1]')
    assert.equal(anonymiser('mac a4:83:e7:12:34:56 ok', ctx).texte, 'mac <MAC> ok')
})

test('10. Jetons génériques, e-mails, données encodées, identifiants Discord', () => {
    let ctx = creerContexte({})
    let cas = [
        ['token eyJhbGciOiJFUzI1NiJ9.eyJpbmNvbm51Ijp0cnVlfQ.aW5jb25udS1zaWduYXR1cmU', 'token <JETON>'],
        ['Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345', 'Authorization: Bearer <JETON>'],
        ['{"refresh_token":"M.R3_BAY.abcdef123456"}', '{"refresh_token":"<JETON>"}'],
        ['GET https://api.exemple.net/x?token=abc123&page=2', 'GET https://api.exemple.net/x?token=<MASQUE>&page=2'],
        ['hook https://discord.com/api/webhooks/123456789012345678/AbCdEf-ghIJ', 'hook <WEBHOOK>'],
        ['contact alice.dupont+mc@exemple.fr merci', 'contact <EMAIL> merci'],
        ['net.minecraft.Object@1a2b3c', 'net.minecraft.Object@1a2b3c'],
        ['fabric-api@0.92.0+1.20.1', 'fabric-api@0.92.0+1.20.1'],
        ['at MC-BOOTSTRAP/io.netty.transport@4.1.82.Final/io.netty.channel.AbstractChannelHandlerContext.invokeChannelRead(Unknown Source)',
            'at MC-BOOTSTRAP/io.netty.transport@4.1.82.Final/io.netty.channel.AbstractChannelHandlerContext.invokeChannelRead(Unknown Source)'],
        ['at TRANSFORMER/spring@5.3.1.RELEASE/org.x.Y', 'at TRANSFORMER/spring@5.3.1.RELEASE/org.x.Y'],
        ['id discord 123456789012345678 fin', 'id discord <ID> fin']
    ]
    for (let [entree, attendu] of cas) assert.equal(anonymiser(entree, ctx).texte, attendu)
    let base64 = 'QUJD'.repeat(60)
    assert.equal(anonymiser(`textures ${base64} fin`, ctx).texte, 'textures <DONNEES_ENCODEES> fin')
    let classe = 'net/minecraft/' + 'abcdefghij/'.repeat(12) + 'Classe'
    assert.ok(classe.length > 140)
    assert.equal(anonymiser(classe, ctx).texte, classe)
})

test('11. GameProfile et entités joueur : alias stables, pseudo du compte reconnu', () => {
    let ctx = contexteMac()
    let texte = [
        `GameProfile{id=aaaaaaaa-1111-2222-3333-444444444444, name=Autre, properties={}, legacy=false}`,
        `GameProfile[name=Autre, id=aaaaaaaa-1111-2222-3333-444444444444]`,
        `GameProfile[id=${UUID_TIRETS}, name=Joueur_Test, properties={}]`,
        `LocalPlayer['Troisieme'/123, l='ClientLevel', x=1.5]`,
        'Autre a cassé un bloc'
    ].join('\n')
    let sortie = anonymiser(texte, ctx).texte.split('\n')
    assert.equal(sortie[0], 'GameProfile{id=<UUID-1>, name=<AUTRE_JOUEUR_1>, properties={}, legacy=false}')
    assert.equal(sortie[1], 'GameProfile[name=<AUTRE_JOUEUR_1>, id=<UUID-1>]')
    assert.equal(sortie[2], 'GameProfile[id=<UUID_JOUEUR>, name=<JOUEUR>, properties={}]')
    assert.equal(sortie[3], 'LocalPlayer[\'<AUTRE_JOUEUR_2>\'/123, l=\'ClientLevel\', x=1.5]')
    assert.equal(sortie[4], '<AUTRE_JOUEUR_1> a cassé un bloc')
    // format d'authlib en 1.20.1 : GameProfile@hash[…]
    let authlib = 'com.mojang.authlib.GameProfile@3c0e2c5f[id=bbbbbbbb-1111-2222-3333-444444444444,name=AutreGars,properties={},legacy=false]\nAutreGars a rejoint'
    assert.equal(anonymiser(authlib, contexteMac()).texte,
        'com.mojang.authlib.GameProfile@3c0e2c5f[id=<UUID-1>,name=<AUTRE_JOUEUR_1>,properties={},legacy=false]\n<AUTRE_JOUEUR_1> a rejoint')
})

test('11 bis. Serveur intégré : autres joueurs et noms de mondes', () => {
    let ctx = contexteMac()
    let texte = [
        '[21:14:00] [Server thread/INFO]: Preparing level "Maison de Alice Martin"',
        '[21:14:01] [Server thread/INFO] [minecraft/PlayerList]: Copain42[/192.168.1.3:51234] logged in with entity id 12 at (1.5, 64.0, 2.5)',
        '[21:14:02] [Server thread/INFO] [minecraft/MinecraftServer]: Copain42 joined the game',
        '[21:14:03] [Server thread/INFO] (Minecraft) Ami_2 left the game',
        '[21:14:04] [Server thread/INFO]: Troisieme lost connection: Disconnected',
        'Saving chunks for level \'ServerLevel[Maison de Alice Martin]\'/minecraft:overworld',
        '\tLevel name: Maison de Alice Martin',
        `${MAC}/Itoria/instances/Itoria/saves/Maison de Alice Martin/region/r.0.0.mca`,
        'Copain42, Ami_2 et Troisieme jouent'
    ].join('\n')
    let { texte: sortie, compteurs } = anonymiser(texte, ctx)
    assert.ok(!/Copain42|Ami_2|Troisieme|Martin|Maison/.test(sortie))
    let lignes = sortie.split('\n')
    assert.equal(lignes[0], '[21:14:00] [Server thread/INFO]: Preparing level "<MONDE>"')
    assert.equal(lignes[1], '[21:14:01] [Server thread/INFO] [minecraft/PlayerList]: <AUTRE_JOUEUR_1>[/<IP>:51234] logged in with entity id 12 at (1.5, 64.0, 2.5)')
    assert.equal(lignes[6], '\tLevel name: <MONDE>')
    assert.equal(lignes[7], '<INSTANCE>/saves/<MONDE>/region/r.0.0.mca')
    assert.equal(lignes[8], '<AUTRE_JOUEUR_1>, <AUTRE_JOUEUR_2> et <AUTRE_JOUEUR_3> jouent')
    assert.equal(compteurs.monde, 4)
    assert.equal(anonymiser(sortie, ctx).texte, sortie)
})

const HS_ERR = [
    '#',
    '# A fatal error has been detected by the Java Runtime Environment:',
    '#',
    '#  SIGSEGV (0xb) at pc=0x000000010a1b2c3d, pid=4242, tid=259',
    '#',
    '# Problematic frame:',
    '# C  [liblwjgl.dylib+0x1234]  Java_org_lwjgl_system_JNI_invoke+0x10',
    '#',
    '# An error report file is saved as: /Users/alice/Library/Application Support/Itoria/instances/Itoria/hs_err_pid4242.log',
    '#',
    '',
    '---------------  S U M M A R Y ------------',
    '',
    `Command Line: -Xmx4G net.minecraft.client.main.Main --username Joueur_Test --accessToken ${JWT}`,
    'Host: Alice-MacBook-Pro, 8 cores, 16G',
    '',
    '---------------  T H R E A D  ---------------',
    '',
    'Current thread (0x00007f): JavaThread "Render thread" [_thread_in_native, id=259]',
    'Native frames: (J=compiled Java code, j=interpreted, Vv=VM code, C=native code)',
    'C  [liblwjgl.dylib+0x1234]  Java_org_lwjgl_system_JNI_invoke+0x10',
    'j  net.minecraft.client.renderer.GameRenderer.render(FJZ)V+42',
    '',
    'siginfo: si_signo: 11 (SIGSEGV)',
    'Registers:',
    'RAX=0x0000000000000000 is pointing into a String "Joueur_Test"',
    '',
    '---------------  P R O C E S S  ---------------',
    '',
    `java_command: net.minecraft.client.main.Main --accessToken ${JWT}`,
    'USERNAME=alice',
    'HOME=/Users/alice'
].join('\n')

test('12. hs_err : en-tête et pile gardés, ligne de commande et environnement retirés', () => {
    let ctx = contexteMac()
    let sortie = anon(HS_ERR, ctx, 'java')
    assert.ok(!sortie.includes('java_command'))
    assert.ok(!sortie.includes('Command Line'))
    assert.ok(!sortie.includes('USERNAME'))
    assert.ok(!sortie.includes('eyJ'))
    sansSecret(sortie)
    assert.match(sortie, /# Problematic frame:\n# C  \[liblwjgl\.dylib\+0x1234\]/)
    assert.match(sortie, /j {2}net\.minecraft\.client\.renderer\.GameRenderer\.render/)
    assert.match(sortie, /\[reste du rapport Java retiré : ligne de commande, variables d'environnement, système\]$/)
    assert.equal(anon(sortie, ctx, 'java'), sortie)
    // sans section THREAD, seul l'en-tête reste
    assert.ok(!regleJava('# a\nCommand Line: --accessToken x\n---------------  P R O C E S S  ---------------\nUSER=x').includes('accessToken'))
})

const PLANTAGE = [
    '---- Minecraft Crash Report ----',
    'Description: Rendering entity in world',
    '',
    'java.lang.NullPointerException: Cannot invoke "Object.toString()"',
    '\tat com.exemple.mod.Rendu.dessiner(Rendu.java:42)',
    '-- Entity being rendered --',
    '\tEntity Type: minecraft:player (net.minecraft.client.player.LocalPlayer)',
    '\tEntity Name: Joueur_Test',
    '-- Affected level --',
    '\tAll players: 2 total; [LocalPlayer[\'Joueur_Test\'/1, l=\'ClientLevel\'], RemotePlayer[\'Autre\'/2]]',
    'Suspected Mods: Exemple Mod (exemplemod), Version: 1.2.3',
    '\tMod List: ',
    '\t\texemplemod-1.2.3.jar |Exemple Mod |exemplemod |1.2.3 |DONE',
    '\tJava Version: 17.0.8, Eclipse Adoptium'
].join('\n')

test('13. Rapport de plantage : joueurs et entité masqués, mods et système gardés', () => {
    let sortie = anon(PLANTAGE, contexteMac(), 'plantage')
    assert.match(sortie, /\tEntity Name: <NOM>/)
    assert.match(sortie, /\tAll players: <JOUEURS_RETIRES>/)
    assert.match(sortie, /Suspected Mods: Exemple Mod \(exemplemod\), Version: 1\.2\.3/)
    assert.match(sortie, /exemplemod-1\.2\.3\.jar \|Exemple Mod/)
    assert.match(sortie, /Java Version: 17\.0\.8/)
    assert.ok(!sortie.includes('Autre'))
    sansSecret(sortie)
})

test('14. Description du joueur anonymisée', () => {
    assert.equal(anon('Mon pseudo est Joueur_Test et mon e-mail jt@exemple.fr', contexteMac(), 'description'), 'Mon pseudo est <JOUEUR> et mon e-mail <EMAIL>')
})

test('15. Idempotence, nombre de lignes, compteurs exacts', () => {
    let ctx = contexteMac()
    let fixtures = [[FORGE, 'latest'], [PLANTAGE, 'plantage'], [HS_ERR, 'java'], ['Setting user: Joueur_Test\n[CHAT] salut\n/192.168.1.2:25565', 'console']]
    for (let [texte, type] of fixtures) {
        let une = anonymiser(texte, ctx, { type })
        let deux = anonymiser(une.texte, ctx, { type })
        assert.equal(deux.texte, une.texte)
        assert.ok(Object.values(deux.compteurs).every(n => n === 0), `second passage sans remplacement (${type})`)
        if (type !== 'java') assert.equal(une.texte.split('\n').length, texte.split('\n').length)
    }
    let { compteurs } = anonymiser([
        'Setting user: Joueur_Test',
        '[CHAT] <Autre> salut',
        '[CHAT] <Autre> encore',
        '/Users/alice/x et /Users/alice/y',
        'Connecting to 192.168.1.20, 25565',
        'mail a@b.fr'
    ].join('\n'), ctx)
    assert.deepEqual(compteurs, { joueur: 1, jetons: 0, chemins: 2, machine: 0, chat: 2, ip: 1, autres_joueurs: 0, monde: 0, email: 1, encode: 0 })
    assert.deepEqual(Object.keys(compteurs), CATEGORIES)
})

test('16. Entrées invalides et comptes étranges : aucune exception', () => {
    for (let entree of [null, undefined, '', 42, {}, []]) assert.equal(anonymiser(entree, contexteMac()).texte, '')
    let ctx = creerContexte({
        comptes: [null, 5, 'x', { name: 12, uuid: {}, access_token: '' }, { name: '', xboxAccount: 'x' }, { name: { a: 1 }, user_info: 7 }, { meta: null }],
        homedir: 42, utilisateurs: [null, 3], machines: [{}]
    })
    assert.equal(anonymiser('rien à masquer 1.2.3', ctx).texte, 'rien à masquer 1.2.3')
    assert.doesNotThrow(() => creerContexte())
    assert.doesNotThrow(() => anonymiser('x', undefined))
    assert.deepEqual(restes('x', undefined), [])
})

test('17. restes() : vide si propre, catégories (jamais les valeurs) sinon', () => {
    let ctx = contexteMac()
    assert.deepEqual(restes(anon(FORGE, ctx), ctx), [])
    let jetonEncode = creerContexte({ comptes: [{ name: 'Joueur_Test', access_token: 'abc+def/ghi=jkl+mno/pqr=stu' }] })
    let r = restes('x?t=abc%2Bdef%2Fghi%3Djkl%2Bmno%2Fpqr%3Dstu', jetonEncode)
    assert.deepEqual(r, ['jeton'])
    let tranche = JWT.slice(Math.floor((JWT.length - 24) / 2), Math.floor((JWT.length - 24) / 2) + 24)
    assert.ok(restes(`morceau ${tranche} coupé`, ctx).includes('jeton'))
    assert.ok(restes('Joueur_Test est resté', ctx).includes('pseudo'))
    let chemin = restes('"/Users/alice/x"', ctx)
    assert.ok(chemin.includes('chemin') && chemin.includes('chemin-perso'))
    assert.ok(restes(JSON.stringify('C:\\Users\\Jean\\x'), ctx).includes('chemin-perso'))
    assert.deepEqual(restes(JSON.stringify('C:\\Users\\<UTILISATEUR>\\x'), ctx), [])
    assert.ok(restes('--accessToken abcdef', ctx).includes('argument-jeton'))
    assert.deepEqual(restes('--accessToken, <MASQUE> --accessToken ❄❄❄', ctx), [])
    // en JSON, un saut de ligne devient « \\n » : un nom en tête de ligne ou après une tabulation est vu quand même
    assert.deepEqual(restes(JSON.stringify(['a\nJoueur_Test']), ctx), ['pseudo'])
    assert.deepEqual(restes(JSON.stringify(['a\talice']), ctx), ['utilisateur'])
    assert.ok(restes(JSON.stringify(['a\nAlice-MacBook-Pro']), ctx).includes('machine'))
    assert.deepEqual(restes(JSON.stringify({ description: 'x', fichiers: [{ contenu: 'ok\r\nJoueur_Test' }] }), ctx), ['pseudo'])
    // entre chevrons et après un code couleur
    assert.deepEqual(restes('x <Joueur_Test> y', ctx), ['pseudo'])
    assert.deepEqual(restes('§6Joueur_Test§r', ctx), ['pseudo'])
    assert.deepEqual(restes('<JOUEUR> <<JOUEUR>> <UTILISATEUR> <MACHINE>', ctx), [])
    for (let categorie of restes(`Joueur_Test ${JWT} ${UUID}`, ctx)) {
        for (let secret of SECRETS) assert.ok(!categorie.includes(secret))
    }
})

test('18. Performance : 4 Mio de journal synthétique en moins de 2 s', () => {
    let modele = [
        '[22:04:29] [Render thread/INFO] [minecraft/Minecraft]: Setting user: Joueur_Test',
        '[22:04:30] [Worker-Main-3/WARN] [mixin/]: Mixin apply for mod exemplemod failed exemplemod.mixins.json:MixinA -> net.minecraft.client.Minecraft',
        `[22:04:31] [main/INFO] [ne.mi.fm.lo.ModSorter/]: Found mod file exemplemod-1.2.3.4.jar in ${MAC}/Itoria/instances/Itoria/mods`,
        '[22:04:32] [Render thread/INFO] [minecraft/ChatComponent]: [CHAT] <Autre> bonjour à tous',
        '[22:04:33] [Netty Client IO #2/INFO]: Connecting to 192.168.1.20, 25565 GameProfile{id=aaaaaaaa-1111-2222-3333-444444444444, name=Autre}'
    ].join('\n') + '\n'
    let texte = modele.repeat(Math.ceil(4 * 1024 * 1024 / modele.length))
    let debut = Date.now()
    let { texte: sortie } = anonymiser(texte, contexteMac(), { type: 'latest' })
    let duree = Date.now() - debut
    assert.ok(duree < 2000, `anonymisation trop lente : ${duree} ms`)
    assert.ok(!sortie.includes('Joueur_Test'))

    // lignes de 4 000 caractères sans espace ni « @ » (hachages, dumps) : pas de retour arrière quadratique
    let longues = Array.from({ length: 375 }, (_, i) => ['a', 'net.minecraft.', 'a-b-', '1.2.3.4.'][i % 4].repeat(4000).slice(0, 3999)).join('\n')
    debut = Date.now()
    anonymiser(longues, contexteMac(), { type: 'latest' })
    duree = Date.now() - debut
    assert.ok(duree < 1000, `lignes longues trop lentes : ${duree} ms`)
})

test('19. Garde de build : la chaîne « src/ » est absente des nouveaux modules', () => {
    // build.js remplace « src/ » par « app/ » dans tout le JS : une regex ou un texte qui la contient serait altéré.
    let interdit = ['s', 'r', 'c', '/'].join('')
    for (let fichier of ['anonymiser.js', 'rapport.js', 'fenetre-rapport.js']) {
        let source = fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'js', 'utils', fichier), 'utf8')
        assert.ok(!source.includes(interdit), `${fichier} contient la chaîne interdite`)
    }
})

test('arguments de lancement écrits en JSON : jeton et pseudo masqués', () => {
    const { masquerArguments } = require('../src/assets/js/utils/anonymiser.js')
    for (let ligne of [
        '["--accessToken","abcdefgh12345678ZZZZ","--username","Joueur_Test"]',
        '{"--accessToken": "abcdefgh12345678ZZZZ", "--uuid": "0123456789abcdef0123456789abcdef"}',
        "['--accessToken', 'abcdefgh12345678ZZZZ']",
        '--accessToken abcdefgh12345678ZZZZ --uuid 0123456789abcdef0123456789abcdef',
        '[--accessToken, abcdefgh12345678ZZZZ, --xuid, 2535000000000000]',
    ]) {
        let sortie = masquerArguments(ligne, {})
        assert.ok(!sortie.includes('abcdefgh12345678ZZZZ'), sortie)
        assert.ok(!sortie.includes('Joueur_Test'), sortie)
        assert.ok(!sortie.includes('0123456789abcdef0123456789abcdef'), sortie)
        assert.ok(!sortie.includes('2535000000000000'), sortie)
    }
})
