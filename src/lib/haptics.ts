// Kleine tik-feedback. Android: vibrate. iOS (18+): een verborgen
// <input type="checkbox" switch> omschakelen geeft een systeem-haptic.
let label: HTMLLabelElement | null = null;

function iosSwitch() {
  if (!label) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.id = 'haptic-switch';
    input.style.display = 'none';
    label = document.createElement('label');
    label.htmlFor = 'haptic-switch';
    label.style.display = 'none';
    document.body.append(input, label);
  }
  label.click();
}

export function haptic(kind: 'light' | 'success' = 'light') {
  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [12, 40, 18] : 8);
      return;
    }
    iosSwitch();
  } catch {
    /* geen haptics beschikbaar */
  }
}
