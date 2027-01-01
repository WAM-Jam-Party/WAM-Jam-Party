import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildShopMenus, loadProgressively } from './shopCategories'

describe('buildShopMenus', () => {
    it('sorts kinds by their tags and leaves out empty menus', () => {
        expect(buildShopMenus([
            { kind: 'synth', tags: ['audio', 'midi', 'instrument'] },
            { kind: 'harp', tags: ['midi', 'generator'] },
            { kind: 'delay', tags: ['audio', 'effect'] },
            { kind: 'speaker', tags: ['consumer'] },
            { kind: 'chest', tags: [] },
        ])).toEqual({
            Audio: { Effect: ['delay'], Other: ['synth'] },
            MIDI: { Generator: ['harp'], Instrument: ['synth'] },
            Other: { Other: ['chest'] },
            Output: { Output: ['speaker'] },
        })
    })
})

describe('loadProgressively', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

    it('reports the others while one kind never answers', async () => {
        const onProgress = vi.fn()
        loadProgressively(['dead', 'a', 'b'], kind => kind === 'dead' ? new Promise(() => {}) : Promise.resolve(kind), onProgress)
        await vi.advanceTimersByTimeAsync(1000)
        expect(onProgress).toHaveBeenCalledExactlyOnceWith([['a', 'a'], ['b', 'b']])
    })

    it('skips the kinds that fail or do not exist', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const onProgress = vi.fn()
        loadProgressively(['broken', 'missing', 'a'], async kind => {
            if (kind === 'broken') throw new Error('broken')
            return kind === 'missing' ? null : kind
        }, onProgress)
        await vi.advanceTimersByTimeAsync(1000)
        expect(onProgress).toHaveBeenLastCalledWith([['a', 'a']])
    })

    it('adds a late kind at its place in the list', async () => {
        const onProgress = vi.fn()
        loadProgressively(['late', 'a'], kind => new Promise(r => setTimeout(() => r(kind), kind === 'late' ? 500 : 0)), onProgress)
        await vi.advanceTimersByTimeAsync(300)
        expect(onProgress).toHaveBeenLastCalledWith([['a', 'a']])
        await vi.advanceTimersByTimeAsync(700)
        expect(onProgress).toHaveBeenLastCalledWith([['late', 'late'], ['a', 'a']])
    })
})
