// A page can plant fields the user never sees and read whatever gets written
// into them. So a field is checked before it is filled, and in doubt counts as
// hidden. The check is not proof that a person sees it (ADR-020).

// A real field is never smaller than this, nor fainter.
const MIN_SIZE = 8;
const MIN_OPACITY = 0.1;

// Where the field must be the topmost thing, as fractions of its box.
const SAMPLES = [
  [0.5, 0.5],
  [0.25, 0.25],
  [0.75, 0.25],
  [0.25, 0.75],
  [0.75, 0.75],
] as const;

type ExtensionElement = Element & { openOrClosedShadowRoot?: ShadowRoot | null };

type ExtensionGlobal = {
  chrome?: { dom?: { openOrClosedShadowRoot?: (el: HTMLElement) => ShadowRoot | null } };
};

// The page can shadow a <form>'s or the document's own properties with a child
// of the same name (<input name="parentElement">), so those are only ever read
// through the getters on the DOM prototypes.
export function native<T>(prototype: object, key: string, node: object): T {
  return Reflect.get(prototype, key, node) as T;
}

// Content scripts can reach closed roots too: chrome.dom in Chrome, a property
// on the element in Firefox.
function shadowRootOf(el: Element): ShadowRoot | null {
  const open = native<ShadowRoot | null>(Element.prototype, 'shadowRoot', el);
  if (open) return open;
  const dom = (globalThis as unknown as ExtensionGlobal).chrome?.dom;
  if (dom?.openOrClosedShadowRoot) {
    return el instanceof HTMLElement ? dom.openOrClosedShadowRoot(el) : null;
  }
  return (el as ExtensionElement).openOrClosedShadowRoot ?? null;
}

// The parent in the rendered (flattened) tree: a slotted node sits inside its
// slot, and the top of a shadow tree inside the host.
function renderedParent(el: Element): Element | null {
  const parent = native<Element | null>(Node.prototype, 'parentElement', el);
  if (!parent) {
    const root = Node.prototype.getRootNode.call(el);
    return root instanceof ShadowRoot ? root.host : null;
  }
  const shadow = shadowRootOf(parent);
  if (!shadow) return parent;
  // assignedSlot is null for a closed root, so look from the slot side.
  const slots = Array.from(shadow.querySelectorAll('slot'));
  return slots.find((slot) => slot.assignedElements().includes(el)) ?? parent;
}

// What a hit test does not tell: how faint the field is, and whether a filter
// or a mask on it or around it hides what is there.
function isPaintedPlainly(el: Element, view: Window): boolean {
  let opacity = 1;
  for (let node: Element | null = el; node; node = renderedParent(node)) {
    const style = view.getComputedStyle(node);
    opacity *= Number(style.opacity || 1);
    const filter = style.filter || 'none';
    // A shadow is the one common filter that cannot hide anything.
    if (filter !== 'none' && !/^(drop-shadow\((?:[^()]|\([^()]*\))*\) ?)+$/.test(filter)) {
      return false;
    }
    if ((style.maskImage || 'none') !== 'none') return false;
    if ((style.getPropertyValue('-webkit-mask-box-image-source') || 'none') !== 'none')
      return false;
  }
  return opacity >= MIN_OPACITY;
}

// A shadow tree's hit test answers for that tree only (Firefox leaves out what
// covers it from outside), so each host up to the document must be on top too.
function isTopAt(el: Element, x: number, y: number): boolean {
  const root = Node.prototype.getRootNode.call(el);
  if (root instanceof ShadowRoot) {
    return (
      ShadowRoot.prototype.elementFromPoint.call(root, x, y) === el && isTopAt(root.host, x, y)
    );
  }
  return Document.prototype.elementFromPoint.call(el.ownerDocument, x, y) === el;
}

// Asks the browser what is on top at several points of the field. Anything
// else there (clipped away, off screen, covered, turned around) is a no.
function isOnScreen(el: HTMLElement): boolean {
  const { left, top, width, height } = Element.prototype.getBoundingClientRect.call(el);
  if (width < MIN_SIZE || height < MIN_SIZE) return false;
  return SAMPLES.every(([x, y]) => isTopAt(el, left + width * x, top + height * y));
}

export function isVisible(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement && el.type === 'hidden') return false;

  const view = native<Window | null>(Document.prototype, 'defaultView', el.ownerDocument);
  if (!view) return false;

  // Both spellings of each option: older Chrome only knows check*.
  const rendered = el.checkVisibility?.({
    checkOpacity: true,
    opacityProperty: true,
    checkVisibilityCSS: true,
    visibilityProperty: true,
  });
  return !!rendered && isPaintedPlainly(el, view) && isOnScreen(el);
}

/**
 * For a fill the user asked for: scrolls the field into view and checks it.
 * scrollIntoView also moves boxes the user cannot scroll (overflow hidden, a
 * locked page), so those are put back before checking. A field that still
 * cannot be seen leaves the page where it was.
 */
export function scrollToVisible(el: HTMLElement): boolean {
  if (isVisible(el)) return true;

  const doc = el.ownerDocument;
  const view = native<Window | null>(Document.prototype, 'defaultView', doc);
  if (!view) return false;
  const html = native<Element>(Document.prototype, 'documentElement', doc);
  const body = native<Element | null>(Document.prototype, 'body', doc);
  const scroller = native<Element | null>(Document.prototype, 'scrollingElement', doc);
  // <html>'s overflow applies to the viewport; <body>'s does when <html> sets none.
  const root = view.getComputedStyle(html);
  const fromBody = !!body && root.overflowX === 'visible' && root.overflowY === 'visible';
  const viewport = fromBody ? view.getComputedStyle(body) : root;

  const before: { node: Element; left: number; top: number }[] = [];
  for (let node = renderedParent(el); node; node = renderedParent(node)) {
    before.push({
      node,
      left: native<number>(Element.prototype, 'scrollLeft', node),
      top: native<number>(Element.prototype, 'scrollTop', node),
    });
  }
  const restore = (node: Element, left: number, top: number) =>
    Reflect.apply(Element.prototype.scrollTo, node, [{ left, top, behavior: 'instant' }]);

  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });

  for (const { node, left, top } of before) {
    const isViewport = node === scroller;
    const style = isViewport ? viewport : view.getComputedStyle(node);
    const canScroll = (overflow: string) =>
      isViewport
        ? overflow !== 'hidden' && overflow !== 'clip'
        : overflow === 'auto' || overflow === 'scroll';
    // The page itself only scrolls down: a field off to the side stays unfilled.
    restore(
      node,
      !isViewport && canScroll(style.overflowX)
        ? native<number>(Element.prototype, 'scrollLeft', node)
        : left,
      canScroll(style.overflowY) ? native<number>(Element.prototype, 'scrollTop', node) : top,
    );
  }

  if (isVisible(el)) return true;
  for (const { node, left, top } of before) restore(node, left, top);
  return false;
}
