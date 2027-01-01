/** The shop menus: menu label, then submenu label, then the kinds listed in it. */
export type ShopMenus = Record<string, Record<string, string[]>>

/**
 * Sort node kinds in the menus of the shop, from their tags. A kind can be in several submenus.
 * Empty menus and submenus are left out.
 */
export function buildShopMenus(entries: { kind: string, tags: string[] }[]): ShopMenus {
    const menus = {
        Video: { Generator: [], Effect: [], Other: [] },
        Audio: { Generator: [], Effect: [], Visualizer: [], Other: [] },
        MIDI: { Generator: [], Instrument: [], Other: [] },
        Automation: { Automation: [] },
        Other: { Other: [], Network: [] },
        Output: { Output: [] },
    } satisfies ShopMenus

    for (const { kind, tags } of entries) {
        const target = [] as string[][]

        if (tags.includes("consumer") && !tags.includes("visualizer")) target.push(menus.Output.Output)

        if (tags.includes("automation")) target.push(menus.Automation.Automation)

        if (tags.includes("instrument")) target.push(menus.MIDI.Instrument)

        if (tags.includes("midi")) {
            if (tags.includes("generator")) target.push(menus.MIDI.Generator)
            else if (tags.includes("instrument")) target.push(menus.MIDI.Instrument)
            else target.push(menus.MIDI.Other)
        }

        if (tags.includes("audio")) {
            if (tags.includes("generator")) target.push(menus.Audio.Generator)
            else if (tags.includes("visualizer")) target.push(menus.Audio.Visualizer)
            else if (tags.includes("effect")) target.push(menus.Audio.Effect)
            else target.push(menus.Audio.Other)
        }

        if (tags.includes("video")) {
            if (tags.includes("generator")) target.push(menus.Video.Generator)
            else if (tags.includes("effect")) target.push(menus.Video.Effect)
            else target.push(menus.Video.Other)
        }

        if (tags.includes("network")) target.push(menus.Other.Network)

        if (target.length === 0) target.push(menus.Other.Other)

        new Set(target).forEach(t => t.push(kind))
    }

    return Object.fromEntries(
        Object.entries(menus as ShopMenus)
            .map(([label, submenus]) => [label, Object.fromEntries(
                Object.entries(submenus).filter(([, kinds]) => kinds.length > 0)
            )] as const)
            .filter(([, submenus]) => Object.keys(submenus).length > 0)
    )
}

/**
 * Load every kind at the same time and report the ones loaded so far, at most once per interval.
 * A kind that fails is skipped, and a kind that never answers does not hold back the others.
 * @param onProgress Called with the loaded kinds, always in the order of `kinds`.
 */
export function loadProgressively<T>(
    kinds: string[],
    load: (kind: string) => Promise<T | null>,
    onProgress: (loaded: [string, T][]) => void,
    interval = 150,
): void {
    const loaded = new Map<string, T>()
    let timer: ReturnType<typeof setTimeout> | undefined

    const report = () => {
        timer = undefined
        onProgress(kinds.filter(kind => loaded.has(kind)).map(kind => [kind, loaded.get(kind)!]))
    }

    for (const kind of kinds) {
        load(kind).then(value => {
            if (value == null) return
            loaded.set(kind, value)
            timer ??= setTimeout(report, interval)
        }).catch(error => console.warn(`[Shop] ${kind} could not be loaded:`, error))
    }
}
