// Render strings as text, never as HTML. Shared by Astro and dynamic result captions.
export const brandParts = value => String(value).split(/(\bRayCal\b)/);
export function setBrandText(el, value) {
  el.replaceChildren(...brandParts(value).map(part => {
    if (part !== 'RayCal') return part;
    const mark = document.createElement('span');
    mark.className = 'raycal-word';
    mark.textContent = part;
    return mark;
  }));
}
