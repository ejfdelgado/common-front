import { Injectable, NgZone } from '@angular/core';
import { Observable, Subject, BehaviorSubject, filter, map, distinctUntilChanged, tap } from 'rxjs';
import { BooleanStateService } from '@services/boolean-state.service';

export const SUPPORTED_LANGUAGES = [
  { code: 'en-US', name: 'English (United States)' },
  { code: 'en-GB', name: 'English (United Kingdom)' },
  { code: 'es-ES', name: 'Spanish (Spain)' },
  { code: 'es-MX', name: 'Spanish (Mexico)' },
  { code: 'fr-FR', name: 'French (France)' },
  { code: 'de-DE', name: 'German (Germany)' },
  { code: 'it-IT', name: 'Italian (Italy)' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)' },
  { code: 'ru-RU', name: 'Russian (Russia)' },
  { code: 'ja-JP', name: 'Japanese (Japan)' },
  { code: 'ko-KR', name: 'Korean (Korea)' },
  { code: 'zh-CN', name: 'Chinese (Simplified, China)' },
  { code: 'zh-TW', name: 'Chinese (Traditional, Taiwan)' },
];

export type VoiceLangType = 'es-ES' | 'en-US' | 'fr-FR';

export interface CommandConfigType {
  confidenceMin: number;
  maxDiffMillis: number;
  type?: 'singleWord' | 'phrase';
}

export interface StartOptions {
  lang?: string;
  autorestart?: boolean;
  /** Reload the page when the microphone permission is granted for the first time (default true). */
  reloadOnFirstGrant?: boolean;
}

export interface RecognizedCommand {
  command: string;
  timestamp: number;
}

// Minimal type for emitted word events
export interface RecognizedWord {
  word: string;
  confidence: number;
  timestamp: number; // epoch ms
  transcript?: string; // full recognized transcript for the result
}

export interface RecognizedWordId extends RecognizedWord {
  id: number;
}

export type RecognitionStatus = 'idle' | 'listening' | 'error' | 'stopped' | 'unsupported';

// Cross-browser type for the Web Speech API
type SpeechRecognitionCtor = new () => SpeechRecognition;

@Injectable({ providedIn: 'root' })
export class VoiceRecognitionService {
  private recognition: SpeechRecognition | null = null;
  private isSupported = false;
  private autoRestart = false;

  // RxJS streams
  private wordSubject = new Subject<RecognizedWord>();
  readonly recognizedWord$ = this.wordSubject.asObservable();
  private word$: Observable<RecognizedWordId> | null = null;
  private command$: Observable<RecognizedCommand> | null = null;

  private transcriptSubject = new Subject<string>();
  readonly transcript$ = this.transcriptSubject.asObservable();

  private statusSubject = new BehaviorSubject<RecognitionStatus>('idle');
  readonly status$ = this.statusSubject.asObservable();

  private errorSubject = new Subject<Error | string>();
  readonly error$ = this.errorSubject.asObservable();

  // optional keywords filter - if provided only these words will be emitted
  private keywords: string[] | null = null;

  constructor(
    private ngZone: NgZone,
    private booleanService: BooleanStateService,
  ) {
    this.setupRecognition();
  }

  private setupRecognition() {
    const win = window as any;
    const SpeechRecognition =
      win.SpeechRecognition ||
      win.webkitSpeechRecognition ||
      win.mozSpeechRecognition ||
      win.msSpeechRecognition;

    if (!SpeechRecognition) {
      this.isSupported = false;
      this.statusSubject.next('unsupported');
      return;
    }

    try {
      this.recognition = new (SpeechRecognition as SpeechRecognitionCtor)();
      this.isSupported = true;

      // configuration defaults
      this.recognition.continuous = true; // keep listening
      this.recognition.interimResults = false; // emit only final results
      this.recognition.lang = 'en-US';

      // wire callbacks using ngZone to ensure Angular change detection runs
      this.recognition.onstart = () => this.runInZone(() => this.statusSubject.next('listening'));
      this.recognition.onend = () => this.runInZone(() => this.statusSubject.next('stopped'));
      this.recognition.onerror = (ev: any) => this.runInZone(() => this.handleError(ev));
      this.recognition.onresult = (ev: SpeechRecognitionEvent) =>
        this.runInZone(() => this.handleResult(ev));
    } catch (err) {
      this.isSupported = false;
      this.statusSubject.next('unsupported');
      this.errorSubject.next(err as Error);
    }
  }

  private runInZone(fn: () => void) {
    this.ngZone.run(fn);
  }

  private permissionWatchStarted = false;

  /**
   * If the microphone permission has not been decided yet ('prompt'), wait for the
   * user to grant it and then reload the page, so recognition starts from a clean state.
   * Does nothing if the permission was already granted/denied or the Permissions API
   * does not support 'microphone' (e.g. some Firefox/Safari versions).
   */
  private async watchMicPermissionForReload() {
    if (this.permissionWatchStarted) return;
    this.permissionWatchStarted = true;
    try {
      if (!navigator.permissions?.query) return;
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      if (status.state !== 'prompt') return;
      status.onchange = () => {
        if (status.state === 'granted') {
          status.onchange = null;
          window.location.reload();
        }
      };
    } catch {
      // 'microphone' is not a queryable permission in this browser; ignore.
    }
  }

  private handleError(ev: any) {
    // event structure varies by browser
    const message = ev?.error ? ev.error : ev?.message ? ev.message : JSON.stringify(ev);
    this.errorSubject.next(message);
    this.statusSubject.next('error');
  }

  private handleResult(ev: SpeechRecognitionEvent) {
    // results may contain multiple results; each result may have multiple alternatives
    const results = ev.results;
    let fullTranscript = '';

    for (let i = ev.resultIndex; i < results.length; i++) {
      const result = results[i];
      if (!result) continue;
      const best = result[0];
      if (!best) continue;
      const transcript = (best.transcript || '').trim();
      fullTranscript += (fullTranscript ? ' ' : '') + transcript;

      // split into words and emit per word
      const words = transcript.split(/\s+/).filter((w) => w.length > 0);
      const timestamp = Date.now();

      words.forEach((w) => {
        const normalized = w.replace(/[.,!?;:\/\"'()\[\]]+/g, '').toLowerCase();
        if (this.keywords && this.keywords.length > 0) {
          // emit only if word matches any keyword (case-insensitive)
          if (!this.keywords.map((k) => k.toLowerCase()).includes(normalized)) return;
        }

        const payload: RecognizedWord = {
          word: normalized,
          confidence: best.confidence ?? 0,
          timestamp,
          transcript: fullTranscript,
        };

        this.wordSubject.next(payload);
      });
    }

    // also emit full transcript once per result callback
    if (fullTranscript) this.transcriptSubject.next(fullTranscript);
  }

  /** Public API */
  start(options: StartOptions) {
    if (!this.isSupported || !this.recognition) {
      this.statusSubject.next('unsupported');
      this.errorSubject.next('Speech Recognition API not supported in this browser');
      return;
    }
    this.booleanService.setState({
      inUse: true,
    });

    if (typeof options.autorestart == 'boolean') {
      this.autoRestart = options.autorestart;
    }

    if (options.lang) this.recognition.lang = options.lang;

    if (options.reloadOnFirstGrant !== false) {
      this.watchMicPermissionForReload();
    }

    try {
      this.recognition.start();

      if (options.autorestart === true) {
        this.recognition.onend = () => {
          if (this.isSupported && this.autoRestart) {
            this.start(options);
          }
        };
      }

      // status will be set by onstart
    } catch (err) {
      // Some browsers throw if start is called while already running
      this.errorSubject.next(err as Error);
    }
  }

  stop() {
    if (!this.recognition) return;
    try {
      this.recognition.stop();
      this.booleanService.setState({
        inUse: false,
        percentage: 0,
      });
      // onend will set status
    } catch (err) {
      this.errorSubject.next(err as Error);
    }
  }

  setKeywords(keywords: string[] | null) {
    this.keywords = keywords && keywords.length > 0 ? keywords : null;
  }

  setContinuous(cont: boolean) {
    if (!this.recognition) return;
    this.recognition.continuous = cont;
  }

  setAutorestart(val: boolean) {
    this.autoRestart = val;
  }

  setInterimResults(enabled: boolean) {
    if (!this.recognition) return;
    this.recognition.interimResults = enabled;
  }

  setLanguage(lang: string) {
    if (!this.recognition) return;
    this.recognition.lang = lang;
  }

  isListening(): boolean {
    return this.statusSubject.value === 'listening';
  }

  supported(): boolean {
    return this.isSupported;
  }

  simplifyWord(word: string) {
    let result = word;
    result = result.toLowerCase().trim();
    return result;
  }

  normalizeString(input: string) {
    return (
      input
        // Normalize accented characters into base + diacritic
        .normalize('NFD')
        // Remove diacritics (accents)
        .replace(/[\u0300-\u036f]/g, '')
        // Keep only letters (A–Z, a–z) and spaces
        .replace(/[^a-zA-Z\s]/g, '')
        // Replace multiple spaces with a single one and trim
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    );
  }

  commandOptions: Map<VoiceLangType, { [key: string]: string }> = new Map();

  clearAllCommands() {
    this.commandOptions = new Map();
  }

  addCommands(map: Map<VoiceLangType, { [key: string]: string }>) {
    map.forEach((dictionary, lang) => {
      if (!(lang in this.commandOptions)) {
        this.commandOptions.set(lang, {});
      }
      const old = this.commandOptions.get(lang);
      if (old) {
        Object.assign(old, dictionary);
        this.commandOptions.set(lang, old);
      }
    });
  }

  singleWordConnect({ confidenceMin, maxDiffMillis, type }: CommandConfigType) {
    let counter: number = 0;
    this.word$ = this.recognizedWord$.pipe(
      filter((w) => w.confidence >= confidenceMin),
      map((w) => ({ ...w, word: this.simplifyWord(w.word) })),
      distinctUntilChanged((prev, curr) => {
        const sameWord = prev.word === curr.word;
        const shortDiffTime = Math.abs(prev.timestamp - curr.timestamp) < maxDiffMillis;
        return sameWord && shortDiffTime;
      }),
      map<RecognizedWord, RecognizedWordId>((w) => {
        const el = w as RecognizedWordId;
        el.id = counter++;
        return el;
      }),
    );
    this.command$ = this.word$.pipe(
      map((word) => {
        let dictionary: { [key: string]: string } | undefined = {};
        if (this.recognition?.lang && this.commandOptions.has(this.recognition.lang as VoiceLangType)) {
          dictionary = this.commandOptions.get(this.recognition.lang as VoiceLangType);
        }
        let simplifiedWord = '';
        if (type == 'phrase') {
          if (word.transcript) {
            simplifiedWord = this.normalizeString(word.transcript);
          }
        } else if (type == 'singleWord') {
          simplifiedWord = this.normalizeString(word.word);
        } else {
          simplifiedWord = this.normalizeString(word.word);
        }

        const comm: RecognizedCommand = {
          command: '',
          timestamp: word.timestamp,
        };
        if (dictionary) {
          const keys = Object.keys(dictionary);
          const filtered = keys.filter((key) => simplifiedWord.indexOf(key) >= 0);
          if (filtered.length > 0) {
            comm.command = dictionary[filtered[0]];
          }
        }
        return comm;
      }),
      filter((w) => w.command != ''),
    );
    return {
      word$: this.word$,
      command$: this.command$,
    };
  }
}
