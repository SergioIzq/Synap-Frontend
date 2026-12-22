import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Note, NoteType } from '../../../core/models';
import { formatDateTime } from '../../../core/utils/dates';
import { RelativeTimePipe } from '../../../shared/pipes/relative-time.pipe';
import { NoteStatusControlComponent } from './note-status-control.component';

const TYPE_META: Record<NoteType, { icon: string; label: string }> = {
  text: { icon: 'pi pi-align-left', label: 'Texto' },
  codeSnippet: { icon: 'pi pi-code', label: 'Código' },
  bookmark: { icon: 'pi pi-link', label: 'Enlace' },
};

/** specs/web-experience "Note summaries show type and age". */
@Component({
  selector: 'app-note-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink, RelativeTimePipe, NoteStatusControlComponent],
  styles: [`
    :host { display: block; }

    article {
      padding: 1.1rem 1.25rem;
      border: 2px solid transparent;
      border-radius: var(--synap-radius-card);
      background: var(--p-content-background);
      transition: box-shadow 0.18s ease;

      &:hover, &:focus-within { box-shadow: var(--synap-card-hover-shadow); }
    }

    /* El código, sobre oscuro en los dos temas: color-scheme cambia también los tokens de dentro. */
    article.codeSnippet { color-scheme: dark; background: var(--synap-code-card-bg); color: var(--p-text-color); }
    /* Un enlace lleva fuera: solo contorno. */
    article.bookmark { border-color: var(--p-content-border-color); background: none; }

    a { display: block; color: inherit; text-decoration: none; }

    .title { margin: 0 0 0.3rem; font-size: var(--synap-text-md); font-weight: 700; line-height: 1.35; letter-spacing: -0.01em; overflow-wrap: anywhere; }
    a:hover .title { text-decoration: underline; }
    .preview { margin: 0; font-size: var(--synap-text-sm); line-height: 1.55; color: var(--p-text-muted-color); overflow-wrap: anywhere; }

    .code {
      margin: 0;
      max-height: 11rem;
      overflow: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-family: var(--synap-font-mono);
      font-size: var(--synap-text-xs);
      line-height: 1.6;
      color: var(--p-primary-color);
    }

    .domain { margin: 0 0 0.2rem; font-size: var(--synap-text-xs); font-weight: 600; color: var(--p-primary-color); overflow-wrap: anywhere; }
    img { display: block; width: 100%; max-height: 10rem; margin-bottom: 0.75rem; object-fit: cover; border-radius: var(--synap-radius-control); }

    .tags { display: flex; flex-wrap: wrap; gap: 0 0.6rem; margin-top: 0.6rem; font-size: var(--synap-text-xs); color: var(--p-text-muted-color); }

    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.6rem;
      margin-top: 0.7rem;
      font-size: var(--synap-text-xs);
      color: var(--p-text-muted-color);

      .type { display: inline-flex; align-items: center; gap: 0.35rem; }
      .type i { font-size: var(--synap-text-xs); }
      .age { margin-left: auto; white-space: nowrap; }
    }
  `],
  template: `
    <article [class]="note.type">
      <a [routerLink]="['/app/notes', note.id]" [attr.aria-label]="typeMeta.label + ': ' + heading()">
        @switch (note.type) {
          @case ('bookmark') {
            @if (note.metadataImageUrl) {
              <img [src]="note.metadataImageUrl" alt="" loading="lazy" />
            }
            <p class="domain">{{ domain() }}</p>
            <h2 class="title">{{ note.metadataTitle ?? note.title ?? note.content }}</h2>
            @if (note.metadataDescription) {
              <p class="preview">{{ preview(note.metadataDescription, 160) }}</p>
            }
          }
          @case ('codeSnippet') {
            @if (note.title) {
              <h2 class="title">{{ note.title }}</h2>
            }
            <pre class="code">{{ preview(note.content, 400) }}</pre>
          }
          @default {
            @if (note.title) {
              <h2 class="title">{{ note.title }}</h2>
            }
            <p class="preview">{{ preview(plainText(note.content), 260) }}</p>
          }
        }

        @if (note.tags.length > 0) {
          <div class="tags">
            @for (tag of note.tags; track tag) { <span>#{{ tag }}</span> }
          </div>
        }
      </a>

      <!-- Outside the link: the status control is a button, and a button inside an anchor is not. -->
      <div class="meta">
        <span class="type"><i [class]="typeMeta.icon" aria-hidden="true"></i>{{ typeMeta.label }}</span>
        <app-note-status-control [note]="note" [heading]="heading()" />
        <span class="age" [title]="fullDate()">{{ note.createdAt | relativeTime }}</span>
      </div>
    </article>
  `,
})
export class NoteCardComponent {
  @Input({ required: true }) note!: Note;

  protected get typeMeta() {
    return TYPE_META[this.note.type] ?? TYPE_META.text;
  }

  protected heading(): string {
    return this.note.title ?? this.note.metadataTitle ?? this.preview(this.note.content, 60);
  }

  protected domain(): string {
    try {
      return new URL(this.note.content.trim()).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  protected fullDate(): string {
    return formatDateTime(this.note.createdAt);
  }

  /** Markdown markers out of a one-paragraph preview; the detail page renders the real thing. */
  protected plainText(markdown: string): string {
    return markdown
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      .replace(/(\*\*|__|\*|_|~~|`)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  protected preview(content: string, max: number): string {
    return content.length > max ? content.slice(0, max).trimEnd() + '…' : content;
  }
}
