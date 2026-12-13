// 局域网的HTTP预览通常没有Clipboard API，保留用户点击触发的传统复制方式。
function legacyCopy(text: string) {
  const control = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.className = 'sr-only';
  field.style.position = 'fixed';
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand('copy');
  } finally {
    field.remove();
    if (control instanceof HTMLElement) control.focus({ preventScroll: true });
  }
}

export async function copyText(text: string, fallback?: HTMLElement): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) {
      if (legacyCopy(text)) return true;
    } else {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 浏览器拒绝复制时，交给用户手动复制。
  }
  if (fallback instanceof HTMLTextAreaElement || fallback instanceof HTMLInputElement) {
    fallback.select();
  } else if (fallback) {
    window.getSelection()?.selectAllChildren(fallback);
  }
  return false;
}
