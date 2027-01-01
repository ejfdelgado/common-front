import { SecurityContext } from '@angular/core';
import type { DomSanitizer } from '@angular/platform-browser';

export function escapeHtml(value: string): string {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

// In a document that isn't shown, nothing runs or is downloaded, not even the onerror of an image
function parseInert(html: string): HTMLElement {
  const div = document.implementation.createHTMLDocument('').createElement('div');
  div.innerHTML = html;
  return div;
}

export function html2text(value: string): string {
  return parseInert(value).textContent ?? '';
}

// Use it before showing as HTML a text that somebody wrote. It removes what can run code, and also
// the styles, except for the bold, italic and underline of EditableInput, which are turned into tags.
export function cleanHtml(sanitizer: DomSanitizer, html: string): string {
  const content = parseInert(html);
  content.querySelectorAll<HTMLElement>('[style]').forEach((element) => {
    const { fontWeight, fontStyle, textDecorationLine } = element.style;
    const tags: string[] = [];
    if (fontWeight.startsWith('bold') || Number(fontWeight) >= 600) {
      tags.push('b');
    }
    if (fontStyle === 'italic') {
      tags.push('i');
    }
    if (textDecorationLine.includes('underline')) {
      tags.push('u');
    }
    tags.forEach((tag) => {
      // Created in the same document: in the one of the page, its images would load
      const wrapper = content.ownerDocument.createElement(tag);
      wrapper.append(...element.childNodes);
      element.append(wrapper);
    });
  });
  // The ones of the lists of tasks of markdown, which would also be removed
  content.querySelectorAll('input[type=checkbox]').forEach((element) => {
    element.replaceWith(element.hasAttribute('checked') ? '☑' : '☐');
  });
  return sanitizer.sanitize(SecurityContext.HTML, content.innerHTML) ?? '';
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
