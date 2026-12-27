// Where the button beside a field and its menu go, in viewport pixels. Pure, so
// the browser tests can aim their clicks at the closed shadow root's contents.

export const BUTTON_SIZE = 22;
export const GAP = 4;
export const MENU_WIDTH = 240;
export const MENU_PADDING = 6;
export const ITEM_HEIGHT = 46;
// Room for two lines: the name of the data the choices would fill.
export const HEADING_HEIGHT = 36;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Right of the field. With the right side off screen, above its right end, or
 * below it when the window has no room above.
 */
export function buttonBox(field: Box, viewportWidth: number): Box {
  const right = field.left + field.width;
  const fitsRight = right + GAP + BUTTON_SIZE <= viewportWidth;
  const above = field.top - BUTTON_SIZE - GAP;
  const offRight = above >= 0 ? above : field.top + field.height + GAP;
  return {
    left: fitsRight ? right + GAP : right - BUTTON_SIZE,
    top: fitsRight ? field.top + (field.height - BUTTON_SIZE) / 2 : offRight,
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
  };
}

export const FORM_BUTTON_WIDTH = 176;
export const FORM_BUTTON_HEIGHT = 26;

/** Above the form's top left corner; in its top right corner when there is no room above. */
export function formButtonBox(form: Box, viewportWidth: number): Box {
  const above = form.top - FORM_BUTTON_HEIGHT - GAP;
  const left = above >= 0 ? form.left : form.left + form.width - FORM_BUTTON_WIDTH;
  return {
    left: Math.max(0, Math.min(left, viewportWidth - FORM_BUTTON_WIDTH)),
    top: above >= 0 ? above : GAP,
    width: FORM_BUTTON_WIDTH,
    height: FORM_BUTTON_HEIGHT,
  };
}

/**
 * Under the button, or above it when a menu that tall would pass the bottom of
 * the window; kept inside the viewport's width.
 */
export function menuOrigin(
  button: Box,
  viewportWidth: number,
  viewportHeight = Number.POSITIVE_INFINITY,
  menuHeight = 0,
): { left: number; top: number } {
  const below = button.top + button.height + GAP;
  return {
    left: Math.max(0, Math.min(button.left, viewportWidth - MENU_WIDTH)),
    top: below + menuHeight <= viewportHeight ? below : Math.max(0, button.top - GAP - menuHeight),
  };
}

/** The menu's heading, above its choices. */
export function headingBox(menu: { left: number; top: number }): Box {
  return {
    left: menu.left + MENU_PADDING,
    top: menu.top + MENU_PADDING,
    width: MENU_WIDTH - 2 * MENU_PADDING,
    height: HEADING_HEIGHT,
  };
}

/** The menu's `index`-th choice. */
export function itemBox(menu: { left: number; top: number }, index: number): Box {
  return {
    left: menu.left + MENU_PADDING,
    top: menu.top + MENU_PADDING + HEADING_HEIGHT + index * ITEM_HEIGHT,
    width: MENU_WIDTH - 2 * MENU_PADDING,
    height: ITEM_HEIGHT,
  };
}
