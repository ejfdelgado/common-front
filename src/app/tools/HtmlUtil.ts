export function escapeHtml(value: string): string {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

export function html2text(value: string): string {
  const div = document.createElement('div');
  div.innerHTML = value;
  return div.innerText;
}

// Where the keys are part of typing / moving between fields, so shortcuts must ignore them
export function isTextEntry(element: HTMLElement): boolean {
  if (element.isContentEditable || element.tagName === 'TEXTAREA') {
    return true;
  }
  if (element.tagName === 'INPUT') {
    const type = (element as HTMLInputElement).type;
    return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'].includes(
      type,
    );
  }
  return false;
}
