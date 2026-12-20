import type { ComputedNode } from './types';
import type { ViewInsets } from './viewport';
import { categoryColor } from './themes';

/** Minimal project heading and an on-demand floating description. */
export class ProjectGraphUI {
  public readonly stageEl: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly details: HTMLElement;
  private readonly detailsContent: HTMLDivElement;

  constructor(private readonly shadow: ShadowRoot, onClose: () => void) {
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        position: relative;
        width: 100%;
        min-height: 480px;
        height: 100%;
        overflow: hidden;
        color: #e8ecf1;
        font-family: "Avenir Next", "Century Gothic", system-ui, sans-serif;
        background: radial-gradient(ellipse at 50% 65%, #10172186, #040609d9 85%);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        box-sizing: border-box;
        container-type: inline-size;
      }
      :host([transparent]) { background: transparent; backdrop-filter: none; }
      *, *::before, *::after { box-sizing: border-box; }
      .pg-shell { height: 100%; min-height: inherit; display: grid; grid-template-rows: auto minmax(0, 1fr); }
      .pg-heading { margin: 0; padding: 24px 16px 4px; text-align: center; color: #eef1f6; font-size: clamp(20px, 3vw, 30px); font-weight: 450; letter-spacing: .15em; text-transform: uppercase; }
      .pg-stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
      .pg-node-label {
        appearance: none; border: 1px solid transparent; border-radius: 0;
        background: #080b10a6; color: #dce2e9; font: 500 11px/1.35 "Avenir Next", system-ui, sans-serif;
        letter-spacing: .025em; padding: 2px 4px; white-space: nowrap;
        max-width: 175px; overflow: hidden; text-overflow: ellipsis;
        cursor: pointer; pointer-events: auto; text-shadow: 0 1px 4px #000;
        transition: opacity .18s ease, color .18s ease;
      }
      .pg-node-label.is-compact { opacity: 1; color: transparent; background: transparent; border: 0; padding: 0; text-shadow: none; }
      .pg-node-label.is-compact:focus-visible { outline: 1px solid white; border-radius: 50%; }
      .pg-node-label.is-progress { color: #9ba9ba; }
      .pg-node-label.is-selected, .pg-node-label.is-hovered, .pg-node-label:focus-visible { color: white; border-bottom-color: var(--pg-node-color); outline: none; }
      .pg-node-label.is-dimmed { opacity: .46; }
      .pg-node-label.is-compact:is(.is-selected, .is-hovered, .is-dimmed, :focus-visible) { color: transparent; border: 0; opacity: 1; }
      .pg-node-label.is-occluded { visibility: hidden; pointer-events: none; }
      .pg-counter { display: grid; justify-items: center; gap: 5px; text-align: center; white-space: nowrap; pointer-events: none; color: #aeb8c5; text-shadow: 0 1px 8px #000; }
      .pg-counter strong { font-size: 22px; font-weight: 450; color: #f2f4f8; line-height: 1; font-variant-numeric: tabular-nums; }
      .pg-counter span { font-size: 9px; letter-spacing: .12em; text-transform: uppercase; }
      .pg-cluster { color: #bac9d9; font-size: 9px; letter-spacing: .04em; white-space: nowrap; pointer-events: none; text-shadow: 0 1px 5px #000; }
      .pg-details {
        position: absolute; top: 50%; transform: translateY(-50%); z-index: 10;
        width: min(280px, 34%); max-height: 85%; overflow: auto;
        padding: 20px 18px; color: #e5ebf2;
        background: linear-gradient(135deg, #101722ed, #080d14c9);
        border-inline-start: 1px solid var(--pg-detail-color, #64758b);
        backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
        box-shadow: 0 12px 32px #0004; scrollbar-width: thin;
      }
      .pg-details[data-side="left"] { left: 18px; }
      .pg-details[data-side="right"] { right: 18px; }
      .pg-details[hidden] { display: none; }
      .pg-details-close { position: absolute; top: 8px; right: 9px; padding: 4px 7px; border: 0; background: none; color: #aeb8c5; font: 20px/1 system-ui; cursor: pointer; }
      .pg-details-close:hover, .pg-details-close:focus-visible { color: #fff; }
      .pg-detail-title { margin: 0 18px 10px 0; color: #f0f4f8; font-size: 18px; font-weight: 550; line-height: 1.25; }
      .pg-detail-description { font-size: 13px; line-height: 1.6; margin: 0 0 14px; color: #bbc6d3; overflow-wrap: anywhere; }
      .pg-detail-tech { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
      .pg-detail-tech span { font-size: 10px; padding: 3px 6px; color: #c9d5e2; border: 1px solid #64758b55; }
      .pg-detail-status { font-size: 10px; color: var(--pg-detail-color); margin: 0 0 8px; }
      .pg-detail-links { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 10px; }
      .pg-detail-links a { font-size: 11px; color: var(--pg-detail-color); text-decoration: underline; text-underline-offset: 3px; }
      @container (max-width: 680px) {
        .pg-details[data-side] { top: auto; bottom: 10px; left: 12px; right: 12px; width: auto; max-height: 43%; transform: none; padding: 14px; }
        .pg-detail-title { font-size: 16px; }
        .pg-detail-description { margin-bottom: 8px; }
      }
      .pg-status { position: absolute; inset: 0; display: grid; place-items: center; padding: 20px; color: #aeb8c5; text-align: center; pointer-events: none; }
      .pg-status[hidden] { display: none; }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; } }
    `;
    const shell = document.createElement('section');
    shell.className = 'pg-shell';
    shell.innerHTML = '<h2 class="pg-heading">Projects</h2><div class="pg-stage" part="stage" aria-label="Project graph"><div class="pg-status" hidden role="status"></div><aside class="pg-details" aria-label="Project details" hidden><button class="pg-details-close" type="button" aria-label="Close project details">×</button><div class="pg-details-content" aria-live="polite"></div></aside></div>';
    shadow.append(style, shell);
    this.stageEl = shell.querySelector('.pg-stage')!;
    this.status = shell.querySelector('.pg-status')!;
    this.details = shell.querySelector('.pg-details')!;
    this.detailsContent = shell.querySelector('.pg-details-content')!;
    this.details.querySelector('button')!.addEventListener('click', onClose);
  }

  public setStatus(message: string | null): void {
    this.status.textContent = message ?? '';
    this.status.hidden = !message;
  }

  public setSelectedProject(project: ComputedNode | null): void {
    this.details.hidden = !project;
    this.detailsContent.replaceChildren();
    if (!project) return;
    this.details.dataset.side = project.computedPosition[0] >= 0 ? 'left' : 'right';
    this.details.style.setProperty('--pg-detail-color', categoryColor(project.normalizedCategory));
    const title = document.createElement('h3');
    title.className = 'pg-detail-title';
    title.textContent = project.title;
    const description = document.createElement('p');
    description.className = 'pg-detail-description';
    description.textContent = project.description;
    this.detailsContent.append(title);
    if (project.status === 'in-progress') {
      const status = document.createElement('p');
      status.className = 'pg-detail-status';
      status.textContent = 'In progress';
      this.detailsContent.append(status);
    }
    this.detailsContent.append(description);
    if (project.technologies.length) {
      const tech = document.createElement('div');
      tech.className = 'pg-detail-tech';
      for (const name of project.technologies) {
        const tag = document.createElement('span');
        tag.textContent = name;
        tech.append(tag);
      }
      this.detailsContent.append(tech);
    }
    const links = document.createElement('div');
    links.className = 'pg-detail-links';
    for (const [label, value] of [['Repository', project.githubUrl], ['Live project', project.liveUrl]] as const) {
      if (!value) continue;
      try {
        const url = new URL(value, document.baseURI);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
        const link = document.createElement('a');
        link.href = url.href;
        link.textContent = label;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        links.append(link);
      } catch { /* Invalid URL; do not render a link. */ }
    }
    if (links.children.length) this.detailsContent.append(links);
  }

  public getDetailsInsets(): ViewInsets {
    if (this.details.hidden) return { left: 0, right: 0, bottom: 0 };
    if (this.stageEl.clientWidth <= 680) return { left: 0, right: 0, bottom: this.details.offsetHeight + 20 };
    const reserved = this.details.offsetWidth + 32;
    return this.details.dataset.side === 'left'
      ? { left: reserved, right: 0, bottom: 0 }
      : { left: 0, right: reserved, bottom: 0 };
  }

  public dispose(): void { this.shadow.replaceChildren(); }
}
