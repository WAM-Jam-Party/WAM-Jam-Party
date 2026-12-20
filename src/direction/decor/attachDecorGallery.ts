import { combineConcertSource, parseConcertSource } from "../regie/src/domain/concert/concertSource.ts";
import type { StageAsset } from "../regie/packages/stage-kit/src/stageAsset.ts";

/** What the gallery needs of the session: its decor, which the director alone changes. */
export interface DecorGallerySession {
    decor(): StageAsset | null
    setDecor(decor: StageAsset | null): void
    subscribe(listener: () => void): () => void
}

/** The ready made decors of the director's workshop (its public/assets/stages, copied to public/regie-stages). */
export const DECOR_LIBRARY: readonly { file: string, name: string, kind: "Scène" | "Ensemble" | "Public", thumbnail: boolean }[] = [
    { file: "festival", name: "Festival · trois écrans", kind: "Scène", thumbnail: false },
    { file: "runway", name: "Horizon · passerelle croisée", kind: "Scène", thumbnail: true },
    { file: "diamond", name: "Prisme · concert néon", kind: "Scène", thumbnail: true },
    { file: "crescent", name: "Luna · jardin de lumière", kind: "Scène", thumbnail: true },
    { file: "arena", name: "Orbit · scène à 360°", kind: "Scène", thumbnail: true },
    { file: "compact", name: "Club · un écran", kind: "Scène", thumbnail: false },
    { file: "aya-stage-simple", name: "Scène simple", kind: "Scène", thumbnail: true },
    { file: "cyberpulse", name: "Portail Cyberpulse", kind: "Ensemble", thumbnail: true },
    { file: "gala", name: "Entrée de gala", kind: "Ensemble", thumbnail: true },
    { file: "garden", name: "Salon végétal", kind: "Ensemble", thumbnail: true },
    { file: "audience-arc", name: "Public · demi-cercle", kind: "Public", thumbnail: true },
]

/**
 * DÉCOR of the RÉGIE group: the director picks a decor of the workshop, or imports one exported from it (a stage, a
 * decor, an assembly, a public, or a whole project), as the director's runtime takes them: a stage replaces the
 * decor, the rest is added to it (combineConcertSource). The decor goes to the whole session.
 *
 * The gallery is the director's own <dialog> (#decor-gallery, styled as the effect gallery), opened by #decor-open.
 */
export function attachDecorGallery(root: HTMLElement, session: DecorGallerySession, base: string): () => void {
    const document = root.ownerDocument
    const open = root.querySelector<HTMLButtonElement>("#decor-open")
    const gallery = root.querySelector<HTMLDialogElement>("#decor-gallery")
    if (!open || !gallery) return () => undefined
    const grid = gallery.querySelector<HTMLElement>("[data-decor=grid]")!
    const status = gallery.querySelector<HTMLElement>("[data-decor=status]")!
    const message = gallery.querySelector<HTMLElement>("[data-decor=message]")!
    const file = gallery.querySelector<HTMLInputElement>("[data-decor=file]")!
    const remove = gallery.querySelector<HTMLButtonElement>("[data-decor=remove]")!
    const current = open.querySelector<HTMLElement>("[data-decor=current]")
    const detach: Array<() => void> = []
    const on = (target: EventTarget, type: string, listener: (event: Event) => void) => {
        target.addEventListener(type, listener)
        detach.push(() => target.removeEventListener(type, listener))
    }
    const say = (text: string, error = false) => {
        message.textContent = text
        if (error) message.dataset.state = "error"; else delete message.dataset.state
    }
    let busy = false

    /** Puts `value` on the stage, as a stage of its own or added to the decor there. */
    const apply = (value: StageAsset) => {
        const next = combineConcertSource(session.decor() ?? undefined, value, () => crypto.randomUUID())
        session.setDecor(next)
        say(`« ${value.name} » est sur la scène, pour toute la session.`)
    }
    const load = async (work: () => Promise<void>) => {
        if (busy) return
        busy = true
        gallery.setAttribute("aria-busy", "true")
        try { await work() }
        catch (error) { say(error instanceof Error ? error.message : "Décor impossible à charger.", true) }
        finally { busy = false; gallery.removeAttribute("aria-busy") }
    }

    for (const entry of DECOR_LIBRARY) {
        const card = document.createElement("button")
        card.type = "button"
        card.className = "wj-decor-card"
        card.dataset.decorFile = entry.file
        const picture = entry.thumbnail
            ? `<img src="${base}regie-stages/${entry.file}.png" alt="" loading="lazy">`
            : `<span class="wj-decor-picture" aria-hidden="true"></span>`
        card.innerHTML = `${picture}<strong></strong><small>${entry.kind}</small>`
        card.querySelector("strong")!.textContent = entry.name
        on(card, "click", () => load(async () => {
            say(`Chargement de « ${entry.name} »…`)
            const response = await fetch(`${base}regie-stages/${entry.file}.json`)
            if (!response.ok) throw new Error(`« ${entry.name} » est introuvable (${response.status}).`)
            apply(parseConcertSource(await response.text()))
        }))
        grid.append(card)
    }
    on(file, "change", () => load(async () => {
        const chosen = file.files?.[0]
        file.value = ""
        if (!chosen) return
        say(`Lecture de « ${chosen.name} »…`)
        apply(parseConcertSource(await chosen.text()))
    }))
    on(remove, "click", () => { session.setDecor(null); say("Décor retiré : la scène de WAM et ses trois écrans reviennent.") })
    on(open, "click", () => {
        if (gallery.open) gallery.close()
        else gallery.show()
        open.setAttribute("aria-expanded", String(gallery.open))
    })
    on(gallery, "close", () => open.setAttribute("aria-expanded", "false"))
    const close = gallery.querySelector("[data-decor=close]")
    if (close) on(close, "click", () => gallery.close())

    const render = () => {
        const decor = session.decor()
        status.textContent = decor ? `Sur la scène : ${decor.name}` : "Aucun décor : la scène de WAM et ses trois écrans."
        if (current) current.textContent = decor ? decor.name : "Aucun"
        remove.disabled = !decor
    }
    detach.push(session.subscribe(render))
    render()
    return () => {
        detach.forEach(stop => stop())
        grid.replaceChildren()
        if (gallery.open) gallery.close()
    }
}
