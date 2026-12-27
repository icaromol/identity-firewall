// Where the button beside a field and its menu go, in viewport pixels. Pure, so
// the browser tests can aim their clicks at the closed shadow root's contents.

export const BUTTON_SIZE = 22;
export const GAP = 4;
export const MENU_WIDTH = 220;
export const MENU_PADDING = 4;
export const ITEM_HEIGHT = 28;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Right of the field; above its right end when the right side is off screen. */
export function buttonBox(field: Box, viewportWidth: number): Box {
  const right = field.left + field.width;
  const fitsRight = right + GAP + BUTTON_SIZE <= viewportWidth;
  return {
    left: fitsRight ? right + GAP : right - BUTTON_SIZE,
    top: fitsRight ? field.top + (field.height - BUTTON_SIZE) / 2 : field.top - BUTTON_SIZE - GAP,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
  };
}

/** Under the button, kept inside the viewport's width. */
export function menuOrigin(button: Box, viewportWidth: number): { left: number; top: number } {
  return {
    left: Math.max(0, Math.min(button.left, viewportWidth - MENU_WIDTH)),
    top: button.top + button.height + GAP,
  };
}

/** The menu's `index`-th choice. */
export function itemBox(menu: { left: number; top: number }, index: number): Box {
  return {
    left: menu.left + MENU_PADDING,
    top: menu.top + MENU_PADDING + index * ITEM_HEIGHT,
    width: MENU_WIDTH - 2 * MENU_PADDING,
    height: ITEM_HEIGHT,
  };
}
