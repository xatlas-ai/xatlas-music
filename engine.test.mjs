import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, wav, midi, pattern, splice } from './engine.mjs'
import { playerEdit } from './music-advisor.mjs'

const ctx = {
  createBuffer(numberOfChannels, length, sampleRate) {
    const planes = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
    return { length, sampleRate, numberOfChannels, getChannelData: (i) => planes[i] }
  },
}
test('1 kHz dual mono at -20 dBFS peak, K weighting, silence gate and WAV encoding', () => {
  for (const rate of [44100, 48000]) {
    const b = ctx.createBuffer(2, rate * 2, rate)
    assert.equal(measure(b).lufs, -Infinity)
    for (let c = 0; c < 2; c++) {
      const x = b.getChannelData(c)
      for (let i = 0; i < x.length; i++) x[i] = 0.1 * Math.sin((2 * Math.PI * i * 1000) / rate)
    }
    const m = measure(b)
    assert.ok(Math.abs(m.lufs + 20) < 0.12, String(m.lufs))
    assert.ok(Math.abs(m.truePeak + 20) < 0.03)
    for (const bits of [16, 24, 32]) {
      const v = new DataView(wav(b, bits))
      assert.equal(v.getUint16(20, true), bits === 32 ? 3 : 1)
      assert.equal(v.getUint16(34, true), bits)
      assert.equal(v.getUint32(24, true), rate)
      assert.equal(v.byteLength, 44 + (2 * rate * 2 * bits) / 8)
    }
  }
})
test('clip operations keep originals and unselected samples intact', () => {
  const b = ctx.createBuffer(1, 8, 2)
  b.getChannelData(0).set([1, 2, 3, 4, 5, 6, 7, 8])
  const op = (kind, val) => [...splice(ctx, b, 1, 2, kind, val).getChannelData(0)]
  assert.deepEqual(op('move', 2), [1, 2, 0, 0, 3, 4, 7, 8])
  assert.deepEqual(op('copy', 2), [1, 2, 3, 4, 3, 4, 7, 8])
  assert.deepEqual(op('silence'), [1, 2, 0, 0, 5, 6, 7, 8])
  assert.deepEqual(op('fadeIn'), [1, 2, 0, 4, 5, 6, 7, 8])
  assert.deepEqual(op('fadeOut'), [1, 2, 3, 0, 5, 6, 7, 8])
  assert.throws(() => op('move', 4))
})
test('MCP selection validates project, range, effect and track IDs', () => {
  const e = { project: 'B3', first: '5', last: '12', action: 'gain', db: '-2', tracks: 'dry,fx' }
  assert.deepEqual(playerEdit(e), { version: 2, ...e })
  for (const patch of [
    { project: 'A2' },
    { first: '13' },
    { last: '17' },
    { action: 'send' },
    { tracks: 'dry,dry' },
    { db: 'NaN' },
    { tracks: 'track13' },
    { first: 1 },
  ])
    assert.throws(() => playerEdit({ ...e, ...patch }))
})
test('MIDI with long rests uses variable-length deltas and a valid track header', () => {
  const grid = pattern().map(() => '0'.repeat(16))
  const data = Buffer.from(midi(grid, 30, 152, 16))
  assert.equal(data.toString('ascii', 0, 4), 'MThd')
  assert.equal(data.readUInt32BE(18), data.length - 22)
  assert.deepEqual([...data.subarray(-6)], [129, 192, 0, 255, 47, 0])
})
