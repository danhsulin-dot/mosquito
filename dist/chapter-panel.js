(function () {
  'use strict';

  const ROOT_ID = 'chapter-nav-root';
  const PANEL_ID = 'chapter-panel';
  const TOGGLE_ID = 'chapter-toggle';
  const POLL_INTERVAL = 500;

  let root;
  let panel;
  let toggle;
  let closeButton;
  let groupsHost;
  let currentLabel;
  let status;
  let api = null;
  let currentId = null;
  let pendingId = null;
  let jumpRequest = 0;
  let isOpen = false;
  let listSignature = '';
  let pollTimer = 0;
  const chapterButtons = new Map();
  const chapterLabels = new Map();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setStatus(message, tone) {
    status.textContent = message;
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
  }

  function setOpen(next, returnFocus) {
    const wasOpen = isOpen;
    isOpen = Boolean(next);
    root.dataset.open = String(isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Collapse chapter navigation' : 'Open chapter navigation');
    panel.setAttribute('aria-hidden', String(!isOpen));

    if (isOpen) {
      if (!wasOpen) {
        const experienceApi = window.ExperienceChapters;
        if (experienceApi && typeof experienceApi.cancelGesture === 'function') {
          try {
            experienceApi.cancelGesture();
          } catch (_error) {
            // Gesture cleanup is best-effort; the navigation must still open.
          }
        }
      }
      panel.removeAttribute('inert');
      requestAnimationFrame(function () {
        const selected = currentId ? chapterButtons.get(currentId) : null;
        (selected || closeButton).focus({ preventScroll: true });
      });
    } else {
      panel.setAttribute('inert', '');
      if (returnFocus) {
        requestAnimationFrame(function () {
          toggle.focus({ preventScroll: true });
        });
      }
    }
  }

  function updateButtonStates() {
    chapterButtons.forEach(function (button, id) {
      const selected = id === currentId;
      const loading = id === pendingId;
      const label = chapterLabels.get(id) || id;
      const state = button.querySelector('.chapter-nav__state');

      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');

      button.setAttribute('aria-disabled', String(loading));
      button.dataset.loading = String(loading);
      button.setAttribute(
        'aria-label',
        loading ? 'Opening ' + label : selected ? label + ', current chapter' : 'Go to ' + label
      );
      state.textContent = loading ? 'Opening' : selected ? 'Current' : '';
    });
  }

  function applyCurrent(id) {
    const next = typeof id === 'string' && id ? id : null;
    if (next === currentId) return;
    currentId = next;
    const label = currentId ? chapterLabels.get(currentId) : null;
    currentLabel.textContent = label || (currentId ? 'Unknown chapter' : 'No chapter entered yet');
    updateButtonStates();
  }

  function normalizedList(candidate) {
    if (!candidate || !Array.isArray(candidate.list)) return [];
    return candidate.list
      .filter(function (item) {
        return item && typeof item.id === 'string' && item.id && typeof item.label === 'string';
      })
      .map(function (item) {
        return {
          id: item.id,
          label: item.label,
          group: typeof item.group === 'string' && item.group ? item.group : 'Other'
        };
      });
  }

  function renderList(list) {
    const signature = list.map(function (item) {
      return item.id + '\u0001' + item.label + '\u0001' + item.group;
    }).join('\u0002');
    if (signature === listSignature) return;

    const focusedChapter = document.activeElement && document.activeElement.dataset
      ? document.activeElement.dataset.chapter
      : null;
    listSignature = signature;
    chapterButtons.clear();
    chapterLabels.clear();
    groupsHost.replaceChildren();

    const grouped = new Map();
    list.forEach(function (item) {
      if (!grouped.has(item.group)) grouped.set(item.group, []);
      grouped.get(item.group).push(item);
      chapterLabels.set(item.id, item.label);
    });

    grouped.forEach(function (items, groupName) {
      const section = element('section', 'chapter-nav__group');
      const title = element('h3', 'chapter-nav__group-title', groupName);
      const buttons = element('div', 'chapter-nav__chapter-list');
      const titleId = 'chapter-group-' + Math.random().toString(36).slice(2, 9);
      title.id = titleId;
      section.setAttribute('aria-labelledby', titleId);

      items.forEach(function (item) {
        const button = element('button', 'chapter-nav__chapter');
        button.type = 'button';
        button.dataset.chapter = item.id;
        button.setAttribute('aria-label', 'Go to ' + item.label);
        const label = element('span', 'chapter-nav__chapter-label', item.label);
        const state = element('span', 'chapter-nav__state', '');
        state.setAttribute('aria-hidden', 'true');
        button.append(label, state);
        button.addEventListener('click', function () {
          jumpTo(item.id);
        });
        chapterButtons.set(item.id, button);
        buttons.append(button);
      });

      section.append(title, buttons);
      groupsHost.append(section);
    });

    if (!list.length) {
      groupsHost.append(element('p', 'chapter-nav__empty', 'No chapters available.'));
      setStatus('Chapters are not ready yet.', 'quiet');
    } else {
      setStatus('Select a chapter to go there.', 'quiet');
    }

    updateButtonStates();
    if (focusedChapter && chapterButtons.has(focusedChapter)) {
      requestAnimationFrame(function () {
        chapterButtons.get(focusedChapter).focus({ preventScroll: true });
      });
    }
  }

  function bindApi() {
    const candidate = window.ExperienceChapters;
    if (!candidate || !Array.isArray(candidate.list) || typeof candidate.jump !== 'function' || typeof candidate.current !== 'function') {
      return false;
    }
    api = candidate;
    renderList(normalizedList(candidate));
    return true;
  }

  function pollCurrent() {
    if (!bindApi()) return;
    try {
      const id = api.current();
      if (typeof id === 'string' || id === null || id === undefined) applyCurrent(id);
    } catch (_error) {
      // The experience can be between scene states; the next poll will retry.
    }
  }

  async function jumpTo(id) {
    if (!bindApi() || !chapterButtons.has(id) || pendingId === id) return;
    const label = chapterLabels.get(id) || id;
    const request = ++jumpRequest;
    pendingId = id;
    panel.setAttribute('aria-busy', 'true');
    updateButtonStates();
    setStatus('Opening: ' + label + '…', 'loading');

    try {
      const result = await api.jump(id);
      if (request !== jumpRequest) return;
      applyCurrent(typeof result === 'string' && result ? result : id);
      setStatus('Now viewing: ' + (chapterLabels.get(currentId) || label) + '.', 'success');
    } catch (_error) {
      if (request !== jumpRequest) return;
      setStatus('Could not open the chapter. Please try again.', 'error');
    } finally {
      if (request !== jumpRequest) return;
      pendingId = null;
      panel.removeAttribute('aria-busy');
      updateButtonStates();
      // Scene entry can focus its canvas; keep the open panel usable by keyboard.
      if (isOpen) chapterButtons.get(id)?.focus({ preventScroll: true });
    }
  }

  function stopExperienceEvent(event) {
    event.stopPropagation();
  }

  function onEscape(event) {
    if (!isOpen || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    setOpen(false, true);
  }

  function onChapterChange(event) {
    if (event && event.detail) applyCurrent(event.detail.id);
  }

  function init() {
    if (document.getElementById(ROOT_ID)) return;

    root = element('div', 'chapter-nav');
    root.id = ROOT_ID;
    root.dataset.open = 'false';

    toggle = element('button', 'chapter-nav__toggle');
    toggle.id = TOGGLE_ID;
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', PANEL_ID);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open chapter navigation');
    const toggleMark = element('span', 'chapter-nav__toggle-mark');
    toggleMark.setAttribute('aria-hidden', 'true');
    toggle.append(toggleMark, element('span', 'chapter-nav__toggle-label', 'Chapters'));

    panel = element('aside', 'chapter-nav__panel');
    panel.id = PANEL_ID;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', 'chapter-panel-title');
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('inert', '');

    const header = element('header', 'chapter-nav__header');
    const headingWrap = element('div', 'chapter-nav__heading');
    const eyebrow = element('p', 'chapter-nav__eyebrow', 'Chapter navigation');
    const heading = element('h2', 'chapter-nav__title', 'Choose a chapter');
    heading.id = 'chapter-panel-title';
    headingWrap.append(eyebrow, heading);
    closeButton = element('button', 'chapter-nav__close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Close chapter navigation');
    header.append(headingWrap, closeButton);

    const current = element('p', 'chapter-nav__current');
    current.append(element('span', 'chapter-nav__current-key', 'Current'));
    currentLabel = element('strong', 'chapter-nav__current-label', 'Loading chapters');
    current.append(currentLabel);

    groupsHost = element('nav', 'chapter-nav__groups');
    groupsHost.setAttribute('aria-label', 'All chapters');

    status = element('p', 'chapter-nav__status', 'Loading chapters…');
    status.id = 'chapter-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');

    panel.append(header, current, groupsHost, status);
    root.append(panel, toggle);
    document.body.append(root);

    toggle.addEventListener('click', function () {
      setOpen(!isOpen, isOpen);
    });
    closeButton.addEventListener('click', function () {
      setOpen(false, true);
    });

    [
      'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
      'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick',
      'touchstart', 'touchmove', 'touchend', 'touchcancel',
      'contextmenu', 'wheel', 'keydown', 'keyup'
    ].forEach(function (eventName) {
      root.addEventListener(eventName, stopExperienceEvent);
    });

    window.addEventListener('keydown', onEscape, true);
    window.addEventListener('experiencechapterchange', onChapterChange);
    pollCurrent();
    pollTimer = window.setInterval(pollCurrent, POLL_INTERVAL);

    window.ChapterPanel = {
      open: function () { setOpen(true, false); },
      close: function () { setOpen(false, true); },
      refresh: pollCurrent,
      getState: function () {
        return {
          open: isOpen,
          current: currentId,
          pending: pendingId,
          chapters: Array.from(chapterButtons.keys())
        };
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
