import './search';

// 直接打开旧的首页链接时，浏览器也能找到收起的演示与原图。
function showLinkedSection() {
  const section = document.getElementById(location.hash.slice(1));
  const details = section?.closest<HTMLDetailsElement>('details.supplement');
  if (section && details && !details.open) {
    details.open = true;
    section.scrollIntoView({ block: 'start' });
  }
}
showLinkedSection();
window.addEventListener('hashchange', showLinkedSection);

const lightbox = document.querySelector<HTMLDialogElement>('#image-lightbox');
const lightboxImage = document.querySelector<HTMLImageElement>('#lightbox-image');
const lightboxBody = document.querySelector<HTMLElement>('.lightbox-body');
const zoomButton = document.querySelector<HTMLButtonElement>('[data-toggle-image-size]');
// 手册的周报截图左侧为导航。以原图比例定位结果表，保留左右滑动和全图查看。
let report = false;
function setImageSize(actual: boolean) {
  if (!lightboxBody || !zoomButton || !lightboxImage) return;
  lightboxBody.toggleAttribute('data-actual-size', actual);
  zoomButton.setAttribute('aria-pressed', String(actual));
  zoomButton.textContent = report ? (actual ? '查看全图' : '放大周报') : '原始尺寸';
  const focus = report && actual;
  lightboxBody.scrollTo({
    top: focus ? lightboxImage.clientHeight * .34 - lightboxBody.clientHeight * .18 : 0,
    left: focus ? lightboxImage.clientWidth * .19 : 0,
    behavior: 'instant',
  });
}
document.querySelectorAll('[data-image-zoom]').forEach(button => button.addEventListener('click', () => {
  // 交班案例和图文演示共用同一张手册原图，弹窗关闭后焦点仍回到当前按钮。
  const sourceId = button.getAttribute('data-image-zoom');
  const image = (sourceId ? document.getElementById(sourceId) : button)?.querySelector('img');
  if (!image || !lightbox || !lightboxImage) return;
  lightboxImage.src = image.currentSrc || image.src;
  lightboxImage.alt = image.alt;
  const caption = document.querySelector('#lightbox-caption');
  if (caption) caption.textContent = image.alt;
  report = sourceId === 'example-report' || !!button.closest('#example-report');
  lightbox.showModal();
  const focus = report && matchMedia('(max-width: 760px)').matches;
  setImageSize(focus);
  lightboxImage.onload = () => {
    if (focus && lightbox.open && lightboxBody?.hasAttribute('data-actual-size')) setImageSize(true);
  };
}));
zoomButton?.addEventListener('click', () => {
  setImageSize(!lightboxBody?.hasAttribute('data-actual-size'));
});
document.querySelector('[data-close-lightbox]')?.addEventListener('click', () => lightbox?.close());
lightbox?.addEventListener('click', event => {
  if (event.target === lightbox) lightbox.close();
});
document.querySelectorAll<HTMLButtonElement>('[data-copy-code]').forEach(button=>button.addEventListener('click',async()=>{const text=button.closest('.code-window')?.querySelector('code')?.textContent??'';try{await navigator.clipboard.writeText(text);button.textContent='已复制';setTimeout(()=>button.textContent='复制代码',1600);}catch{button.textContent='请选中代码复制';}}));
document.querySelectorAll<HTMLElement>('[data-tabs]').forEach(group => {
  const tabs = [...group.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  if (!tabs.length) return;
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls') ?? ''));
  const counter = group.querySelector<HTMLElement>('[data-tab-position]');
  const gallery = group.dataset.tabs === 'gallery';
  let selectedIndex = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');

  function activate(index: number, direction = index - selectedIndex) {
    if (index === selectedIndex) return;
    const panel = panels[index];
    if (gallery && panel) panel.dataset.slideFrom = direction < 0 ? 'left' : 'right';

    tabs.forEach((tab, tabIndex) => {
      const active = tabIndex === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      const tabPanel = panels[tabIndex];
      if (tabPanel) tabPanel.hidden = !active;
    });
    selectedIndex = index;
    if (group.dataset.tabs === 'enterprise') history.replaceState({ ...history.state, enterpriseTopic: tabs[index].id }, '');
    if (counter) counter.textContent = `${index + 1} / ${tabs.length}`;
    if (panel) {
      panel.classList.remove('is-tab-entering');
      void panel.offsetWidth;
      panel.classList.add('is-tab-entering');
    }
  }

  if (group.dataset.tabs === 'enterprise' && history.state?.enterpriseTopic) {
    const saved = tabs.findIndex(tab => tab.id === history.state.enterpriseTopic);
    if (saved >= 0) activate(saved);
  }

  function move(step: number) {
    const index = (selectedIndex + step + tabs.length) % tabs.length;
    activate(index, step);
    return tabs[index];
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1).focus();
    });
  });
  group.querySelectorAll<HTMLButtonElement>('[data-tab-step]').forEach(button => {
    button.addEventListener('click', () => move(button.dataset.tabStep === '-1' ? -1 : 1));
  });
  if (gallery) {
    // 只在访客主动播放时轮播。切换、读图或离开页面时停在当前场景。
    const playback = group.querySelector<HTMLButtonElement>('[data-playback]')!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    function play(enabled: boolean) {
      window.clearInterval(timer);
      timer = enabled ? window.setInterval(() => move(1), 8500) : undefined;
      playback.setAttribute('aria-label', enabled ? '暂停轮播' : '播放轮播');
      playback.toggleAttribute('data-playing', enabled);
    }
    playback.addEventListener('click', () => play(timer === undefined));
    document.querySelector('[data-demo]')?.addEventListener('click', () => {
      activate(0);
      play(!reduced.matches);
    });
    group.addEventListener('click', event => {
      if (!playback.contains(event.target as Node)) play(false);
    });
    group.addEventListener('keydown', event => {
      if (event.target !== playback) play(false);
    });
    group.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.closest('[role=tabpanel]')) play(false);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) play(false); });
    reduced.addEventListener('change', () => play(false));
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) play(false);
    }).observe(group);
  }
});
const progress=document.querySelector<HTMLElement>('.reading-progress');if(progress)window.addEventListener('scroll',()=>{const top=document.querySelector<HTMLElement>('.doc-content')?.offsetTop??0;const end=document.querySelector<HTMLElement>('.doc-content')?.offsetHeight??1;progress.style.width=Math.max(0,Math.min(100,(window.scrollY-top+innerHeight*.3)/end*100))+'%';},{passive:true});
const tocLinks=[...document.querySelectorAll<HTMLAnchorElement>('.doc-toc a')];if(tocLinks.length){const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting)tocLinks.forEach(link=>link.classList.toggle('active',decodeURIComponent(link.hash.slice(1))===entry.target.id));});},{rootMargin:'-10% 0px -70% 0px'});document.querySelectorAll('.doc-content h2,.doc-content h3').forEach(h=>observer.observe(h));}

// 全站滚动渐显与卡片鼠标聚光灯（遵守减少动态效果偏好）
const motionReduced = matchMedia('(prefers-reduced-motion: reduce)');
const revealNodes = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
if (revealNodes.length) {
  if (motionReduced.matches || !('IntersectionObserver' in window)) {
    revealNodes.forEach(node => node.classList.add('is-visible'));
  } else {
    document.documentElement.classList.add('motion-ready');
    const revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    }, { threshold: 0.08, rootMargin: '0px 0px -28px 0px' });
    revealNodes.forEach(node => revealObserver.observe(node));
  }
}

document.querySelectorAll<HTMLElement>('[data-spotlight]').forEach(card => {
  card.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || motionReduced.matches) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  });
});
