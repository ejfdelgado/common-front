import { Pipe, PipeTransform } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Marked } from 'marked';
import { cleanHtml } from '../tools/HtmlUtil';

const renderer: any = {
  link({ href, text, tokens }: any) {
    return `<a href="${href}" title="${text ?? ''}" target="_blank">${this.parser.parseInline(tokens)}</a>`;
  },
};

const marked = new Marked({ renderer, breaks: true });

@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  constructor(private sanitizer: DomSanitizer) { }

  transform(text: string | null | undefined): string {
    if (!text) {
      return '';
    }
    const html = marked.parse(text) as string;
    return cleanHtml(this.sanitizer, html);
  }
}
