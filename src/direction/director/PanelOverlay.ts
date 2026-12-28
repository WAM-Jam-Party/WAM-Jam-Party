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
/* The VirtualCam director's interface (regie.scoped.css) over WAM's view: only its own boxes take the pointer */
#wj-regie { position: fixed !important; inset: 0; z-index: 1100; pointer-events: none; background: none !important; font-size: 13px; }
#wj-regie > * { pointer-events: auto; }
/* Top right: WAM's key guide (PCPlatform) opens top left, under its "?" button */
body #wj-regie > header { top: 56px; left: auto; right: 12px; padding: 10px 12px; }
body #wj-regie .header-actions { margin-top: 0; }
/* The RÉGIE group and the help move like the state panel (attachDraggablePanel), double click puts them back */
body #wj-regie > header.is-draggable, body #wj-regie .help-text.is-draggable { pointer-events: auto; cursor: grab; user-select: none; touch-action: none; }
body #wj-regie > header.is-placed, body #wj-regie .help-text.is-placed { right: auto; bottom: auto; }
body #wj-regie > header.is-dragging, body #wj-regie .help-text.is-dragging { cursor: grabbing; border-color: #f2b64c; }
body #wj-regie .transition-gallery { inset: 56px calc(24px + var(--wj-regie-header, 300px)) auto auto; }
body #wj-regie .camera-preview:not(.is-placed) { top: 56px; right: calc(24px + var(--wj-regie-header, 300px)); }
body #wj-regie .projection-framing:not(.is-placed) { top: auto; bottom: 24px; right: 24px; }
/* No camera yet: what needs one is dimmed, « Ajouter une caméra » stands out */
body #wj-regie .wj-preview-draft-note { flex-basis: 100%; margin: .35rem 0 0; color: #f2c879; font-size: .78rem; }
body #wj-regie [data-preview-draft="apply"] { border-color: #dc9b33; color: #f2d3a1; }
body #wj-regie.wj-regie-empty #director-panel-open, body #wj-regie.wj-regie-empty #camera-preview-open, body #wj-regie.wj-regie-empty #camera-remove { opacity: .45; }
body #wj-regie.wj-regie-empty #camera-add { border-color: #f2b64c; }
/* DÉCOR: the workshop's decors as cards, under the RÉGIE group's left */
body #wj-regie .decor-gallery { width: min(520px, calc(100vw - 32px)); max-height: 70dvh; }
body #wj-regie .wj-decor-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin: 8px 0; }
body #wj-regie .wj-decor-card { display: grid; gap: 3px; padding: 6px; text-align: left; border: 1px solid #344759; border-radius: 8px; background: #16222e; color: #e4edf5; cursor: pointer; }
body #wj-regie .wj-decor-card:hover, body #wj-regie .wj-decor-card:focus-visible { border-color: #f2b64c; }
body #wj-regie .wj-decor-card img, body #wj-regie .wj-decor-picture { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 5px; background: linear-gradient(135deg, #24384a, #101823); }
body #wj-regie .wj-decor-card strong { font-size: 12px; }
body #wj-regie .wj-decor-card small { color: #8ea8bd; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; }
body #wj-regie .decor-gallery[aria-busy="true"] .wj-decor-card { opacity: .6; pointer-events: none; }
body #wj-regie .wj-decor-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
body #wj-regie .wj-decor-actions .player-open { margin-top: 0; }
body #wj-regie .wj-decor-actions input[type=file] { display: none; }
/* The help opens in the middle, clear of WAM's key guide (left) and of the RÉGIE group (right) */
body #wj-regie .help-text { top: 56px; left: max(12px, calc(50% - 210px)); max-height: calc(100vh - 200px); overflow-y: auto; }
.wj-director-thumb { position: absolute; top: 15%; width: 6px; height: 70%; margin-left: -3px; border-radius: 3px; }
`
    document.head.append(style)
}
