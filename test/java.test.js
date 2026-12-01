// Tests de utils/java.js : Java natif ou Intel sur les Mac Apple Silicon selon la version de Minecraft.
const test = require('node:test')
const assert = require('node:assert/strict')
const { versionAvecNatifsArm64, javaIntelSurMac, choixJavaMac, estMacAppleSilicon } = require('../src/assets/js/utils/java.js')

test('les versions des instances Itoria prennent le Java natif', () => {
    for (let v of ['1.20.1', '1.21.1', '1.19', '1.19.4', '1.21', ' 1.21.1 ']) {
        assert.equal(versionAvecNatifsArm64(v), true, v)
        assert.equal(javaIntelSurMac(v), false, v)
    }
})

test('les versions antérieures à 1.19 gardent le Java Intel', () => {
    for (let v of ['1.18.2', '1.16.5', '1.12.2', '1.8.9', '1.7.10', '1.18']) {
        assert.equal(javaIntelSurMac(v), true, v)
    }
})

test('une version illisible garde le Java Intel', () => {
    for (let v of [undefined, null, '', 'latest', '24w14a', '1.20.1-pre1', '1.21-rc1', 'abc', '1', '1.x']) {
        assert.equal(javaIntelSurMac(v), true, String(v))
    }
})

test('une version majeure future prend le Java natif', () => {
    assert.equal(javaIntelSurMac('2.0'), false)
    assert.equal(javaIntelSurMac('26.1'), false)
})

test('le choix « intel » force Rosetta pour toutes les versions', () => {
    for (let v of ['1.20.1', '1.21.1', '1.12.2', undefined]) assert.equal(javaIntelSurMac(v, 'intel'), true, String(v))
})

test('le choix « natif » ou absent suit la version', () => {
    assert.equal(javaIntelSurMac('1.21.1', 'natif'), false)
    assert.equal(javaIntelSurMac('1.21.1'), false)
    assert.equal(javaIntelSurMac('1.16.5', 'natif'), true)
})

test('une valeur enregistrée inconnue vaut « natif »', () => {
    for (let v of [undefined, null, '', 'INTEL', 'silicon', true, 1]) assert.equal(choixJavaMac(v), 'natif', String(v))
    assert.equal(choixJavaMac('intel'), 'intel')
    assert.equal(javaIntelSurMac('1.21.1', 'nimporte'), false)
})

test('le choix ne concerne que les Mac Apple Silicon', () => {
    assert.equal(estMacAppleSilicon('darwin', 'arm64'), true)
    assert.equal(estMacAppleSilicon('darwin', 'x64'), false)
    assert.equal(estMacAppleSilicon('win32', 'arm64'), false)
    assert.equal(estMacAppleSilicon('linux', 'arm64'), false)
})
