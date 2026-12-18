import { panelButtonsFor } from "../regie/src/domain/direction/panelLayout.ts";
import type { PanelButtonDefinition, PanelButtonId } from "../regie/src/domain/direction/panelLayout.ts";
import { isPanelSlider, sliderFaceOffset, sliderFractionAt } from "../regie/src/domain/direction/panelSlider.ts";
import type { DirectorPanelModel, PanelButtonState } from "../regie/src/application/presentation/directorPanelModel.ts";
import type { DirectorPanelView } from "../regie/src/application/commands/directorPanel.ts";

/** Size of the director's board, in the units of its layout. */
const BOARD = { width: 13, height: 8.2 }
/** Share of the view's height the board takes, as in the VirtualCam director. */
const HEIGHT_SHARE = .41
const STORAGE_KEY = "wamjam.director.panel"

/** Text areas of the board, where the VirtualCam director draws them: x, y (centre), width, height. */
const AREAS = {
    title: [-3.2, 3.65, 5.4, .5],
    camerasHeading: [-3.2, 3.05, 5.4, .4],
    screensHeading: [2.7, 3.05, 6.1, .4],
    selection: [-3.2, -1.62, 5.4, .5],
    routes: [-3.2, -2.55, 5.4, 1.12],
    message: [2.7, -3.22, 6.1, 1.15],
} as const

/** The commands the overlay sends to the director's panel. */
export interface PanelCommands {
    activate(id: PanelButtonId): Promise<void>
    slide(id: "fov-slider", fraction: number): void
    escape(): void
}

/**
 * The director's console drawn over the view, like the VirtualCam director's overlaid panel: the same keys at the
 * same places, the same colours, the same states, from the same panel model. Hidden at first; moved by dragging
 * its case, back in place with a double click; its place is kept in this browser.
 *
 * Its clicks stay its own: they never reach the world behind it.
 */
export class PanelOverlay implements DirectorPanelView {
    readonly element: HTMLDivElement
    private readonly board: HTMLDivElement
    private readonly keys = new Map<PanelButtonId, HTMLButtonElement>()
    private readonly areas = new Map<keyof typeof AREAS, HTMLDivElement>()
    private readonly help: HTMLDivElement
    private commands: PanelCommands | null = null
    private model: DirectorPanelModel | null = null
    private hovered: PanelButtonId | null = null
    private keySignature = ""
    private offset: { x: number, y: number } | null = null
    private readonly onResize = () => this.place()
    private readonly onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape" && this.isOpen()) this.commands?.escape()
    }

    constructor(document: Document) {
        this.element = document.createElement("div")
        this.element.className = "wj-director-panel"
        this.element.hidden = true
        this.board = document.createElement("div")
        this.board.className = "wj-director-board"
        this.element.append(this.board)
        for (const name of Object.keys(AREAS) as (keyof typeof AREAS)[]) {
            const area = document.createElement("div")
            area.className = `wj-director-area wj-director-${name}`
            const [x, y, width, height] = AREAS[name]
            this.layout(area, x, y, width, height)
            this.board.append(area)
            this.areas.set(name, area)
        }
        const title = this.areas.get("title")!
        title.textContent = "RÉGIE · CONCERT LIVE"
        title.dataset.fontScale = "1.25"
        this.applyLayout(title)
        this.areas.get("camerasHeading")!.textContent = "CAMÉRAS"
        this.areas.get("screensHeading")!.textContent = "ÉCRANS CIBLES"

        this.help = document.createElement("div")
        this.help.className = "wj-director-help"
        this.help.hidden = true
        this.help.innerHTML = HELP
        this.element.append(this.help)

        // Clicks, presses and wheel turns on the console are the console's: WAM's pointers listen on the document
        for (const type of ["mousedown", "mouseup", "click", "pointerdown", "pointerup", "wheel", "contextmenu"]) {
            this.element.addEventListener(type, event => event.stopPropagation())
        }
        this.attachDrag()
        document.defaultView?.addEventListener("resize", this.onResize)
        document.addEventListener("keydown", this.onKey)
        installDirectorStyle(document)
        try { this.offset = JSON.parse(document.defaultView?.localStorage.getItem(STORAGE_KEY) ?? "null") } catch { this.offset = null }
    }

    /** The panel commands the keys call: set once the console exists. */
    connect(commands: PanelCommands | null): void {
        this.commands = commands
    }

    isOpen(): boolean {
        return !this.element.hidden
    }

    setOpen(open: boolean): void {
        this.element.hidden = !open
        if (open) this.place()
    }

    render(model: DirectorPanelModel): void {
        this.model = model
        const screens = model.buttons.filter(button => button.id.startsWith("screen-")).map(button => Number(button.id.slice(7)))
        const definitions = panelButtonsFor(screens)
        const signature = definitions.map(definition => definition.id).join()
        if (signature !== this.keySignature) this.buildKeys(definitions, signature)

        for (const button of model.buttons) this.paint(button)
        this.areas.get("selection")!.textContent = model.selected
        this.areas.get("routes")!.innerText = model.routes.join("\n")
        const reason = model.buttons.find(button => button.id === this.hovered)?.reason
        const message = this.areas.get("message")!
        message.textContent = reason || model.message
        message.classList.toggle("wj-director-error", model.error && !reason)
        this.help.hidden = !model.helpVisible
    }

    dispose(): void {
        this.element.ownerDocument.defaultView?.removeEventListener("resize", this.onResize)
        this.element.ownerDocument.removeEventListener("keydown", this.onKey)
        this.element.remove()
    }

    // ---- Keys ----

    private buildKeys(definitions: readonly PanelButtonDefinition[], signature: string): void {
        for (const key of this.keys.values()) key.remove()
        this.keys.clear()
        for (const definition of definitions) {
            const key = this.element.ownerDocument.createElement("button")
            key.className = "wj-director-key"
            key.type = "button"
            key.dataset.key = definition.id
            this.layout(key, definition.x, definition.y, definition.width, definition.height)
            key.addEventListener("mouseenter", () => this.hover(definition.id))
            key.addEventListener("mouseleave", () => { if (this.hovered === definition.id) this.hover(null) })
            if (isPanelSlider(definition.id)) this.attachSlider(key, definition)
            else key.addEventListener("click", () => { void this.commands?.activate(definition.id) })
            this.board.append(key)
            this.keys.set(definition.id, key)
        }
        this.keySignature = signature
    }

    private paint(button: PanelButtonState): void {
        const key = this.keys.get(button.id)
        if (!key) return
        key.hidden = !(button.visible && button.onPanel)
        key.classList.toggle("wj-camera-key", button.id.startsWith("camera-"))
        key.style.background = !button.enabled ? "#263039" : button.selected ? "#705324" : button.id === "broadcast" ? "#9b511c" : "#203e50"
        key.style.color = !button.enabled ? "#82939e" : "#f0f7fa"
        key.style.borderColor = this.hovered === button.id ? "#ffffff" : button.selected ? "#ffd16a" : button.onAir ? "#6ee7c4" : "#527e91"
        key.setAttribute("aria-disabled", String(!button.enabled))
        key.title = button.reason
        key.replaceChildren()
        const label = key.ownerDocument.createElement("span")
        label.className = "wj-director-key-label"
        label.textContent = button.label
        key.append(label)
        if (button.detail) {
            const detail = key.ownerDocument.createElement("span")
            detail.className = "wj-director-key-detail"
            detail.innerText = button.detail
            key.append(detail)
        }
        if (button.slider !== undefined) {
            const thumb = key.ownerDocument.createElement("span")
            thumb.className = "wj-director-thumb"
            const width = parseFloat(key.style.width)
            thumb.style.left = `${width / 2 + sliderFaceOffset(button.slider, width)}px`
            thumb.style.background = button.enabled ? "#6ee7c4" : "#5d6b74"
            key.append(thumb)
        }
    }

    private hover(id: PanelButtonId | null): void {
        this.hovered = id
        if (this.model) this.render(this.model)
    }

    /** Pressing places the value under the pointer, dragging changes it continuously. */
    private attachSlider(key: HTMLButtonElement, definition: PanelButtonDefinition): void {
        const slide = (event: PointerEvent) => {
            const box = key.getBoundingClientRect()
            this.commands?.slide(definition.id as "fov-slider", sliderFractionAt((event.clientX - box.left) / box.width))
        }
        key.addEventListener("pointerdown", event => {
            key.setPointerCapture(event.pointerId)
            slide(event)
            const move = (next: PointerEvent) => slide(next)
            const end = () => { key.removeEventListener("pointermove", move); key.removeEventListener("pointerup", end); key.removeEventListener("pointercancel", end) }
            key.addEventListener("pointermove", move)
            key.addEventListener("pointerup", end)
            key.addEventListener("pointercancel", end)
        })
    }

    // ---- Place ----

    /** Pixels per unit of the board's layout. */
    private scale(): number {
        return (this.element.ownerDocument.defaultView?.innerHeight ?? 720) * HEIGHT_SHARE / BOARD.height
    }

    /** Places a key or text area of the layout (centre x, y; y upwards) on the board. */
    private layout(element: HTMLElement, x: number, y: number, width: number, height: number): void {
        element.dataset.layout = JSON.stringify([x, y, width, height])
        this.applyLayout(element)
    }

    private applyLayout(element: HTMLElement): void {
        const [x, y, width, height] = JSON.parse(element.dataset.layout!) as number[]
        const scale = this.scale()
        element.style.left = `${(x - width / 2 + BOARD.width / 2) * scale}px`
        element.style.top = `${(BOARD.height / 2 - y - height / 2) * scale}px`
        element.style.width = `${width * scale}px`
        element.style.height = `${height * scale}px`
        element.style.fontSize = `${Math.max(9, .26 * scale) * Number(element.dataset.fontScale ?? 1)}px`
    }

    /** Bottom right by default, or where the director left it, always entirely in view. */
    private place(): void {
        const view = this.element.ownerDocument.defaultView
        if (!view) return
        const scale = this.scale(), width = BOARD.width * scale, height = BOARD.height * scale
        this.board.style.width = `${width}px`
        this.board.style.height = `${height}px`
        for (const element of this.board.querySelectorAll<HTMLElement>("[data-layout]")) this.applyLayout(element)
        if (this.model) this.render(this.model)
        const x = this.offset?.x ?? view.innerWidth - width - 16
        const y = this.offset?.y ?? view.innerHeight - height - 16
        this.element.style.left = `${Math.min(Math.max(0, x), Math.max(0, view.innerWidth - width))}px`
        this.element.style.top = `${Math.min(Math.max(0, y), Math.max(0, view.innerHeight - height))}px`
    }

    private attachDrag(): void {
        this.board.addEventListener("pointerdown", event => {
            if (event.target !== this.board && !(event.target as HTMLElement).classList.contains("wj-director-area")) return
            const start = { x: event.clientX, y: event.clientY, left: this.element.offsetLeft, top: this.element.offsetTop }
            this.board.setPointerCapture(event.pointerId)
            const move = (next: PointerEvent) => {
                this.offset = { x: start.left + next.clientX - start.x, y: start.top + next.clientY - start.y }
                this.place()
            }
            const end = () => {
                this.board.removeEventListener("pointermove", move)
                this.board.removeEventListener("pointerup", end)
                this.element.ownerDocument.defaultView?.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.offset))
            }
            this.board.addEventListener("pointermove", move)
            this.board.addEventListener("pointerup", end)
        })
        this.board.addEventListener("dblclick", event => {
            if (event.target !== this.board && !(event.target as HTMLElement).classList.contains("wj-director-area")) return
            this.offset = null
            this.element.ownerDocument.defaultView?.localStorage.removeItem(STORAGE_KEY)
            this.place()
        })
    }
}

const HELP = `
<h3>Régie</h3>
<p><b>CAMÉRAS</b> : choisir la caméra à cadrer ou à diffuser. Un clic sur le boîtier d’une caméra dans la scène la choisit aussi ; un second clic masque ou affiche son cadre.</p>
<p><b>ÉCRANS CIBLES</b> : cocher les écrans qui recevront la caméra ; <b>TOUS LES ÉCRANS</b> les coche tous.</p>
<p><b>DIFFUSER</b> : envoie la caméra choisie sur les écrans cochés, pour tous les participants.</p>
<p><b>DÉPLACER</b>, <b>ORIENTER</b> : poignées sur la caméra choisie ; un second appui retire l’outil. Échap annule le geste en cours.</p>
<p><b>FOV</b> : champ vertical, de 20° à 90°. <b>VISER LA SCÈNE</b> oriente vers les musiciens ; <b>RÉINITIALISER</b> rend le cadrage d’origine.</p>
<p><b>AIDES</b> : axe et cadre jaunes de la caméra choisie. <b>VUE RÉGIE</b> : vue d’ensemble de la scène.</p>
<p>Ajouter une caméra la pose devant vous ; on ne peut pas supprimer une caméra à l’antenne ni la dernière.</p>
`

export function installDirectorStyle(document: Document): void {
    if (document.getElementById("wj-director-style")) return
    const style = document.createElement("style")
    style.id = "wj-director-style"
    style.textContent = `
.wj-director-panel { position: fixed; z-index: 1200; user-select: none; font-family: system-ui, sans-serif; }
.wj-director-panel[hidden] { display: none; }
.wj-director-board { position: relative; background: #13232d; border: 2px solid #355567; border-radius: 6px; box-shadow: 0 8px 30px rgba(0,0,0,.45); cursor: move; }
.wj-director-area { position: absolute; display: flex; align-items: center; justify-content: center; text-align: center; color: #c9e4ec; white-space: pre-line; overflow: hidden; line-height: 1.15; }
.wj-director-title { color: #c9e4ec; font-weight: 700; white-space: nowrap; }
.wj-director-selection { color: #ffd16a; }
.wj-director-routes { color: #a5efd7; }
.wj-director-message.wj-director-error { color: #ffc0b4; }
.wj-director-key { position: absolute; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 2px solid #527e91; border-radius: 4px; padding: 0; cursor: pointer; font-weight: 700; line-height: 1.1; overflow: hidden; }
.wj-director-key[hidden] { display: none; }
.wj-director-key[aria-disabled="true"] { cursor: not-allowed; }
.wj-director-key.wj-camera-key .wj-director-key-label { font-size: 2em; }
.wj-director-key-detail { font-size: .7em; font-weight: 600; white-space: pre-line; }
.wj-director-thumb { position: absolute; top: 15%; width: 6px; height: 70%; margin-left: -3px; border-radius: 3px; }
.wj-director-help { position: absolute; bottom: 100%; right: 0; margin-bottom: 8px; width: 420px; max-width: 90vw; background: rgba(15, 25, 32, .96); color: #dcecf2; border: 1px solid #355567; border-radius: 6px; padding: 10px 14px; font-size: 13px; line-height: 1.35; }
.wj-director-help h3 { margin: 0 0 6px; color: #ffd16a; font-size: 14px; }
.wj-director-help p { margin: 4px 0; }
.wj-director-header { position: fixed; top: 56px; left: 12px; z-index: 1200; display: flex; flex-direction: column; gap: 6px; width: 190px; font-family: system-ui, sans-serif; }
.wj-director-header-title { color: #9fd3ff; font-size: 11px; font-weight: 700; letter-spacing: .08em; background: rgba(0,0,0,.45); padding: 2px 6px; border-radius: 3px; align-self: flex-start; }
.wj-director-header button { height: 32px; border: 1px solid #355567; border-radius: 4px; background: #1b3442; color: #e8f4f8; font-size: 13px; cursor: pointer; text-align: left; padding: 0 10px; }
.wj-director-header button[aria-pressed="true"] { background: #5a4a1c; border-color: #ffd16a; color: #ffe7a8; }
`
    document.head.append(style)
}
