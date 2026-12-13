import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FullscreenService } from '@services/fullscreen.service';
import { getBucketFilePath, getSquarePath, getThumbnailPath } from '@tools/BucketPaths';
import { epochTo } from '@tools/DateUtils';
import { isMobile } from '@tools/mobile';
import { DateOptionType } from 'types/DateTypes';
import { ImageTypeData } from 'types/ImageTypes';
import { Marked } from 'marked';
import { html2text } from '../tools/HtmlUtil';

const renderer: any = {
  link({ href, raw, text, tokens, type }: any) {
    return `<a href="${href}" title="${text ?? ''}" target="_blank">${this.parser.parseInline(tokens)}</a>`;
  },
};

const marked = new Marked({ renderer, breaks: true });

export abstract class CommonComponent {
  cache: { [key: string]: SafeHtml } = {};
  onChangeList: Function[] = [];
  onTouchedList: Function[] = [];
  isFullScreen: boolean = false;

  constructor(
    public sanitizer: DomSanitizer,
    public fullScreenSrv: FullscreenService,
  ) {}

  onChange(value: any) {
    this.onChangeList.forEach((el) => {
      el(value);
    });
  }

  onTouched() {
    this.onTouchedList.forEach((el) => {
      el();
    });
  }

  // ControlValueAccessor contract: each call REPLACES the previous handler. When Angular moves the
  // field to another FormControl (e.g. the parent form is rebuilt) it registers a noop that throws
  // "There is no FormControl instance attached..." in dev mode; accumulating handlers kept that
  // noop (and the old control's handler) alive, so the new control never received the value.
  registerOnChange(fn: (value: any) => void): Function {
    this.onChangeList = [fn];
    return () => {
      const ix = this.onChangeList.indexOf(fn);
      if (ix >= 0) {
        this.onChangeList.splice(ix, 1);
      }
    };
  }

  registerOnTouched(fn: () => void): Function {
    this.onTouchedList = [fn];
    return () => {
      const ix = this.onTouchedList.indexOf(fn);
      if (ix >= 0) {
        this.onTouchedList.splice(ix, 1);
      }
    };
  }

  public sanitizeMD(text: string) {
    const temp = marked.parse(text) as string;
    return this.sanitizeText(temp);
  }

  public md2plain(md: string) {
    const htmlText = marked.parse(md) as string;
    const plainText = html2text(htmlText);
    return plainText;
  }

  public sanitizeText(text?: string | null, max?: number) {
    if (!text) {
      return '';
    }
    if (max) {
      if (text.length > max) {
        text = text.substring(0, max) + '...';
      }
    }
    if (text in this.cache) {
      return this.cache[text];
    } else {
      this.cache[text] = this.sanitizer.bypassSecurityTrustHtml(text);
      return this.cache[text];
    }
  }

  public isMobile() {
    return isMobile();
  }

  epochTo(millis: number, type: DateOptionType = 'v1') {
    return epochTo(millis, type);
  }

  getBucketFilePath(value: string | null) {
    return getBucketFilePath(value);
  }

  getBucketFilePathWithType(value: string, type: ImageTypeData) {
    if (type == 'big') {
      return getBucketFilePath(value);
    } else if (type == 'thumbnail') {
      return getBucketFilePath(getThumbnailPath(value));
    } else {
      return getBucketFilePath(getSquarePath(value));
    }
  }

  setFullScreen(value: boolean) {
    this.isFullScreen = value;
    if (value) {
      this.fullScreenSrv.enterFullscreen();
    } else {
      this.fullScreenSrv.exitFullscreen();
    }
  }
}
