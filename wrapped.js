/**
 * L Wrapped 2026 — Interactive Checklist & HD Social Card Exporter
 * Pure client-side HTML5 Canvas renderer (Feed 1080×1350 & Story 1080×1920).
 */
(() => {
    'use strict';

    const STORAGE_KEY = 'l_wrapped_2026_v1';
    const EVENTS = (Array.isArray(window.L_EVENTS_2026) ? [...window.L_EVENTS_2026] : [])
        .sort((a, b) => a.date.localeCompare(b.date));
    const MONTHS = window.L_WRAPPED_MONTHS || [];
    const RANKS = Array.isArray(window.L_WRAPPED_RANKS) ? window.L_WRAPPED_RANKS : [];
    const EVENT_MAP = new Map(EVENTS.map((ev) => [ev.id, ev]));
    const MONTH_MAP = new Map(MONTHS.map((m) => [m.num, m]));

    const CANVAS_DIMS = {
        feed: { width: 1080, height: 1350, fileSuffix: 'Feed' },
        story: { width: 1080, height: 1920, fileSuffix: 'Story' },
    };

    const FONT_DISPLAY = "'Outfit', 'Mitr', 'Prompt', sans-serif";
    const FONT_THAI_HEAD = "'Mitr', 'Prompt', 'Outfit', sans-serif";
    const FONT_BODY = "'Prompt', 'Outfit', sans-serif";

    const wordSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter('th', { granularity: 'word' })
        : null;

    /* ============ STATE ============ */
    const state = {
        // Map<eventId, Set<dayId>> — single-day events store Set([ev.date]); multi-day events store selected subset
        checkedDays: new Map(),
        fanName: '',
        format: 'feed',
        showCalendar: true,
        filter: 'all',
        search: '',
        lastClearedDays: null,
        hasRenderedOnce: false,
    };

    const assets = {
        profile: null,
        mascot: null,
        loaded: false,
        fontsReady: false,
    };

    let renderToken = 0;
    let statusTimer = null;

    /* ============ DOM REFS ============ */
    const dom = {
        heroCount: document.getElementById('hero-count'),
        heroMonths: document.getElementById('hero-months'),
        heroRankChip: document.getElementById('hero-rank-chip'),
        heroRankName: document.getElementById('hero-rank-name'),
        heroRankSub: document.getElementById('hero-rank-sub'),
        progressBadge: document.getElementById('checklist-progress-badge'),
        filterCheckedCount: document.getElementById('filter-checked-count'),
        searchInput: document.getElementById('event-search'),
        searchClearBtn: document.getElementById('search-clear-btn'),
        toolbar: document.querySelector('.controls-toolbar'),
        filterBtns: Array.from(document.querySelectorAll('.controls-toolbar [data-filter]')),
        selectVisibleBtn: document.getElementById('select-visible-btn'),
        clearAllBtn: document.getElementById('clear-all-btn'),
        eventsContainer: document.getElementById('events-container'),
        eventsEmpty: document.getElementById('events-empty'),
        eventsEmptyTitle: document.getElementById('events-empty-title'),
        eventsEmptyDesc: document.getElementById('events-empty-desc'),
        resetFiltersBtn: document.getElementById('reset-filters-btn'),
        fanNameInput: document.getElementById('fan-name-input'),
        fanNameCounter: document.getElementById('fan-name-counter'),
        formatBtns: Array.from(document.querySelectorAll('[data-format]')),
        showCalendarInputs: Array.from(document.querySelectorAll('[data-show-calendar]')),
        previewFrame: document.getElementById('preview-frame'),
        canvas: document.getElementById('wrapped-preview-canvas'),
        expandPreviewBtn: document.getElementById('expand-preview-btn'),
        downloadBtn: document.getElementById('download-btn'),
        shareBtn: document.getElementById('share-btn'),
        copyBtn: document.getElementById('copy-btn'),
        statusEl: document.getElementById('wrapped-status'),
        undoClearBtn: document.getElementById('undo-clear-btn'),
        mobileDockCount: document.getElementById('mobile-dock-count'),
        mobileDockRank: document.getElementById('mobile-dock-rank'),
        mobilePreviewBtn: document.getElementById('mobile-preview-btn'),
        mobileDownloadBtn: document.getElementById('mobile-download-btn'),
        previewDialog: document.getElementById('preview-dialog'),
        dialogCloseBtn: document.getElementById('dialog-close-btn'),
        dialogPreviewImg: document.getElementById('dialog-preview-img'),
        dialogShareBtn: document.getElementById('dialog-share-btn'),
        dialogDownloadBtn: document.getElementById('dialog-download-btn'),
    };

    const supportsHasSelector = typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
        ? CSS.supports('selector(:has(*))')
        : true;

    /* ============ EVENT DAY HELPERS ============ */
    function getEventDays(ev) {
        if (Array.isArray(ev.days) && ev.days.length > 0) {
            return ev.days;
        }
        return [{ id: ev.date, label: ev.dateLabel, month: ev.month }];
    }

    function isMultiDay(ev) {
        return Array.isArray(ev.days) && ev.days.length > 1;
    }

    function getSelectedDaySet(eventId) {
        return state.checkedDays.get(eventId) || null;
    }

    function isEventChecked(eventId) {
        const set = state.checkedDays.get(eventId);
        return Boolean(set && set.size > 0);
    }

    function isEventFullyChecked(ev) {
        const set = state.checkedDays.get(ev.id);
        return Boolean(set && set.size >= getEventDays(ev).length);
    }

    function selectAllDaysForEvent(ev) {
        state.checkedDays.set(ev.id, new Set(getEventDays(ev).map((d) => d.id)));
    }

    function clearDaysForEvent(ev) {
        state.checkedDays.delete(ev.id);
    }

    function toggleSingleDay(ev, dayId, checked) {
        const validIds = new Set(getEventDays(ev).map((d) => d.id));
        if (!validIds.has(dayId)) return;
        let set = state.checkedDays.get(ev.id);
        if (checked) {
            if (!set) {
                set = new Set();
                state.checkedDays.set(ev.id, set);
            }
            set.add(dayId);
        } else if (set) {
            set.delete(dayId);
            if (set.size === 0) {
                state.checkedDays.delete(ev.id);
            }
        }
    }

    /* ============ PERSISTENCE ============ */
    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);

            if (parsed.checkedDays && typeof parsed.checkedDays === 'object' && !Array.isArray(parsed.checkedDays)) {
                Object.entries(parsed.checkedDays).forEach(([eventId, dayIds]) => {
                    const ev = EVENT_MAP.get(eventId);
                    if (!ev || !Array.isArray(dayIds)) return;
                    const validIds = new Set(getEventDays(ev).map((d) => d.id));
                    const nextSet = new Set();
                    dayIds.forEach((dId) => {
                        if (validIds.has(dId)) nextSet.add(dId);
                    });
                    if (nextSet.size > 0) {
                        state.checkedDays.set(eventId, nextSet);
                    }
                });
            } else if (Array.isArray(parsed.checkedIds)) {
                // Backward-compatible migration from legacy checkedIds array
                parsed.checkedIds.forEach((id) => {
                    const ev = EVENT_MAP.get(id);
                    if (ev) selectAllDaysForEvent(ev);
                });
            }

            if (typeof parsed.fanName === 'string') {
                state.fanName = parsed.fanName.slice(0, 26);
            }
            if (parsed.format === 'feed' || parsed.format === 'story') {
                state.format = parsed.format;
            }
            if (typeof parsed.showCalendar === 'boolean') {
                state.showCalendar = parsed.showCalendar;
            }
        } catch {
            // Ignore storage errors (private mode / quota)
        }
    }

    function saveState() {
        try {
            const serializedDays = {};
            state.checkedDays.forEach((set, eventId) => {
                if (set.size > 0) {
                    serializedDays[eventId] = Array.from(set);
                }
            });
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                checkedDays: serializedDays,
                fanName: state.fanName,
                format: state.format,
                showCalendar: state.showCalendar,
            }));
        } catch {
            // Ignore storage errors
        }
    }

    /* ============ COMPUTED STATS & MULTI-FACTOR RANKING ============ */
    function getAttendedEvents() {
        return EVENTS.filter((ev) => isEventChecked(ev.id));
    }

    function evaluateRank({ count, total, milestoneCount, extraDays, activeMonths, hasBothHalves }) {
        const fallback = RANKS[0] || {
            id: 'heartline',
            minScore: 0,
            labelTh: 'ผู้ประสบภัยสายส่งใจ',
            labelEn: 'Heartline Supporter',
            desc: 'ส่งแรงใจให้แอลจากหน้าจอ ปีหน้าเจอกันหน้างานนะ!',
            badge: 'heart',
            icon: 'fa-heart',
            color: '#BE185D',
            accent: '#EC4899',
            bg: '#FCE7F3',
            border: '#F9A8D4',
        };

        if (count === 0) {
            return { rank: fallback, score: 0 };
        }

        const score =
            count * 2 +
            milestoneCount * 0.5 +
            extraDays * 0.5 +
            activeMonths * 1 +
            (hasBothHalves ? 2 : 0);

        // 100% completion tier (43 / 43 events)
        const allClearRank = RANKS.find((r) => r.allEvents);
        if (allClearRank && count >= total && total > 0) {
            return { rank: allClearRank, score };
        }

        // 35+ events legend tier
        const legendRank = RANKS.find((r) => typeof r.minCount === 'number');
        if (legendRank && count >= legendRank.minCount) {
            return { rank: legendRank, score };
        }

        // Score + minimum event tiers (1–34 events)
        let chosenIdx = 0;
        for (let i = 0; i < RANKS.length; i += 1) {
            const r = RANKS[i];
            if (r.allEvents || typeof r.minCount === 'number') continue;
            if (score >= (r.minScore ?? 0) && count >= (r.minEvents ?? 0)) {
                chosenIdx = i;
            }
        }

        // Guardrail: a single multi-day event stays at Tier 1 (ผู้ประสบภัยหน้าใหม่)
        if (count === 1 && chosenIdx > 1) {
            chosenIdx = 1;
        }

        return { rank: RANKS[chosenIdx] || fallback, score };
    }

    function getStats() {
        const attended = getAttendedEvents();
        const total = EVENTS.length;
        const count = attended.length;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;

        const monthCounts = Array(12).fill(0);
        let totalDays = 0;
        let milestoneCount = 0;
        const allSelectedDays = [];

        attended.forEach((ev) => {
            if (ev.highlight) milestoneCount += 1;
            const selectedSet = state.checkedDays.get(ev.id);
            const evDays = getEventDays(ev).filter((d) => selectedSet && selectedSet.has(d.id));
            totalDays += evDays.length;

            const uniqueMonths = new Set();
            evDays.forEach((d) => {
                if (d.month >= 1 && d.month <= 12) uniqueMonths.add(d.month);
                allSelectedDays.push(d);
            });
            uniqueMonths.forEach((m) => {
                monthCounts[m - 1] += 1;
            });
        });

        allSelectedDays.sort((a, b) => a.id.localeCompare(b.id));
        const firstDay = allSelectedDays[0] || null;
        const lastDay = allSelectedDays[allSelectedDays.length - 1] || null;

        const extraDays = Math.max(0, totalDays - count);
        const activeMonths = monthCounts.filter((c) => c > 0).length;
        const hasBothHalves =
            monthCounts.slice(0, 6).some((c) => c > 0) &&
            monthCounts.slice(6, 12).some((c) => c > 0);

        let topMonth = null;
        let topMonthCount = 0;
        monthCounts.forEach((c, idx) => {
            if (c > topMonthCount) {
                topMonthCount = c;
                topMonth = MONTH_MAP.get(idx + 1) || null;
            }
        });

        const { rank, score } = evaluateRank({
            count,
            total,
            milestoneCount,
            extraDays,
            activeMonths,
            hasBothHalves,
        });

        return {
            attended,
            total,
            count,
            totalDays,
            extraDays,
            milestoneCount,
            pct,
            monthCounts,
            activeMonths,
            hasBothHalves,
            topMonth,
            topMonthCount,
            firstDay,
            lastDay,
            rank,
            score,
        };
    }

    function getFilteredEvents() {
        const query = state.search.trim().toLowerCase();
        return EVENTS.filter((ev) => {
            if (state.filter === 'checked' && !isEventChecked(ev.id)) {
                return false;
            }
            if (query) {
                const month = MONTH_MAP.get(ev.month);
                const dayLabels = getEventDays(ev).map((d) => d.label).join(' ');
                const haystack = [
                    ev.title,
                    ev.location,
                    ev.dateLabel,
                    ev.enDate,
                    dayLabels,
                    month ? `${month.fullTh} ${month.shortTh} ${month.en}` : '',
                ].join(' ').toLowerCase();
                if (!haystack.includes(query)) return false;
            }
            return true;
        });
    }

    /* ============ STATUS FEEDBACK ============ */
    function showStatus(message, { isError = false, showUndo = false, persist = false } = {}) {
        if (!dom.statusEl) return;
        clearTimeout(statusTimer);
        dom.statusEl.textContent = message;
        dom.statusEl.classList.toggle('is-error', isError);
        if (dom.undoClearBtn) {
            dom.undoClearBtn.hidden = !showUndo;
        }
        if (!persist) {
            statusTimer = setTimeout(() => {
                if (dom.statusEl.textContent === message) {
                    dom.statusEl.textContent = '';
                    dom.statusEl.classList.remove('is-error');
                    if (dom.undoClearBtn) dom.undoClearBtn.hidden = true;
                }
            }, 5200);
        }
    }

    /* ============ UI RENDERING ============ */
    function createEl(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    }

    function renderEventList() {
        const container = dom.eventsContainer;
        if (!container) return;

        const filtered = getFilteredEvents();
        container.innerHTML = '';

        if (filtered.length === 0) {
            if (dom.eventsEmpty) {
                dom.eventsEmpty.hidden = false;
                if (state.filter === 'checked' && state.checkedDays.size === 0) {
                    dom.eventsEmptyTitle.textContent = 'ยังไม่ได้ติ๊กงานในปี 2026 เลย';
                    dom.eventsEmptyDesc.textContent = 'กดดูงานทั้งหมดแล้วติ๊กงานที่เคยไปมาได้เลยนะ หรือจะเซฟการ์ด “ผู้ประสบภัยสายส่งใจ” ก็ได้เหมือนกัน!';
                } else {
                    dom.eventsEmptyTitle.textContent = 'ไม่พบงานที่ตรงกับตัวกรองนี้';
                    dom.eventsEmptyDesc.textContent = 'ลองล้างคำค้นหาหรือกลับมาดูรายการงานทั้งหมดในปี 2026 ได้เลยนะ';
                }
            }
            return;
        }

        if (dom.eventsEmpty) dom.eventsEmpty.hidden = true;

        // Group filtered events by month
        const groups = new Map();
        filtered.forEach((ev) => {
            if (!groups.has(ev.month)) groups.set(ev.month, []);
            groups.get(ev.month).push(ev);
        });

        const frag = document.createDocumentFragment();
        groups.forEach((monthEvents, monthNum) => {
            const monthInfo = MONTH_MAP.get(monthNum) || { fullTh: `เดือน ${monthNum}`, en: '' };
            const checkedInMonth = monthEvents.filter((ev) => isEventChecked(ev.id)).length;
            const allInMonthChecked = checkedInMonth === monthEvents.length;

            const section = createEl('section', 'month-section');
            section.setAttribute('aria-label', `${monthInfo.fullTh} 2026`);

            const header = createEl('div', 'month-header');
            const titleWrap = createEl('div', 'month-title-wrap');
            titleWrap.appendChild(createEl('span', 'month-dot')).setAttribute('aria-hidden', 'true');
            titleWrap.appendChild(createEl('h3', 'month-title', monthInfo.fullTh));
            if (monthInfo.en) {
                titleWrap.appendChild(createEl('span', 'month-en', monthInfo.en));
            }
            const countSpan = createEl(
                'span',
                `month-count${checkedInMonth > 0 ? ' has-checked' : ''}`,
                `${checkedInMonth}/${monthEvents.length}`
            );
            titleWrap.appendChild(countSpan);

            const toggleBtn = createEl(
                'button',
                'month-toggle-btn',
                allInMonthChecked ? 'ยกเลิกเดือนนี้' : 'ติ๊กทั้งเดือน'
            );
            toggleBtn.type = 'button';
            toggleBtn.addEventListener('click', () => {
                if (allInMonthChecked) {
                    monthEvents.forEach((ev) => clearDaysForEvent(ev));
                } else {
                    monthEvents.forEach((ev) => selectAllDaysForEvent(ev));
                }
                state.lastClearedDays = null;
                saveState();
                syncAll();
            });

            header.appendChild(titleWrap);
            header.appendChild(toggleBtn);
            section.appendChild(header);

            const updateMonthHeader = () => {
                const newCheckedInMonth = monthEvents.filter((item) => isEventChecked(item.id)).length;
                countSpan.textContent = `${newCheckedInMonth}/${monthEvents.length}`;
                countSpan.classList.toggle('has-checked', newCheckedInMonth > 0);
                toggleBtn.textContent = newCheckedInMonth === monthEvents.length ? 'ยกเลิกเดือนนี้' : 'ติ๊กทั้งเดือน';
            };

            const list = createEl('div', 'month-list');
            monthEvents.forEach((ev) => {
                const multi = isMultiDay(ev);
                const evDays = getEventDays(ev);
                const selectedSet = getSelectedDaySet(ev.id);
                const selCount = selectedSet ? selectedSet.size : 0;
                const allSelected = selCount >= evDays.length;
                const partialSelected = selCount > 0 && selCount < evDays.length;

                const label = createEl('label', `event-ticket${!supportsHasSelector && selCount > 0 ? ' is-checked' : ''}`);

                const input = document.createElement('input');
                input.type = 'checkbox';
                input.className = 'ticket-checkbox';
                input.value = ev.id;
                input.checked = allSelected;
                input.indeterminate = partialSelected;

                const datePill = createEl('span', 'ticket-date-pill', ev.dateLabel);

                const body = createEl('span', 'ticket-body');
                body.appendChild(createEl('span', 'ticket-title', ev.title));

                const meta = createEl('span', 'ticket-meta');
                const loc = createEl('span', 'ticket-location');
                const locIcon = createEl('i', 'fas fa-location-dot');
                locIcon.setAttribute('aria-hidden', 'true');
                loc.appendChild(locIcon);
                loc.appendChild(document.createTextNode(ev.location));
                meta.appendChild(loc);
                body.appendChild(meta);

                const side = createEl('span', 'ticket-side');
                const stamp = createEl('span', 'ticket-stamp');
                const stampIcon = createEl('i', 'fas fa-star');
                stampIcon.setAttribute('aria-hidden', 'true');
                const stampText = document.createTextNode(
                    multi
                        ? (allSelected ? 'ครบทุกวัน' : `ไป ${selCount}/${evDays.length} วัน`)
                        : 'ไปมาแล้ว'
                );
                stamp.appendChild(stampIcon);
                stamp.appendChild(stampText);
                stamp.setAttribute('aria-hidden', 'true');
                side.appendChild(stamp);

                label.appendChild(input);
                label.appendChild(datePill);
                label.appendChild(body);
                label.appendChild(side);

                if (!multi) {
                    input.addEventListener('change', () => {
                        if (input.checked) {
                            selectAllDaysForEvent(ev);
                        } else {
                            clearDaysForEvent(ev);
                        }
                        if (!supportsHasSelector) {
                            label.classList.toggle('is-checked', input.checked);
                        }
                        state.lastClearedDays = null;
                        saveState();
                        syncSummaryAndCard();
                        updateMonthHeader();
                        if (state.filter === 'checked' && !input.checked) {
                            renderEventList();
                        }
                    });
                    list.appendChild(label);
                } else {
                    const card = createEl('div', `event-ticket-card${!supportsHasSelector && selCount > 0 ? ' is-checked' : ''}`);
                    card.appendChild(label);

                    const daysBar = createEl('div', 'ticket-days-bar');
                    daysBar.setAttribute('role', 'group');
                    daysBar.setAttribute('aria-label', `เลือกวันที่ไป ${ev.title}`);
                    daysBar.appendChild(createEl('span', 'ticket-days-label', 'วันที่ไป:'));

                    const dayInputs = [];
                    const allBtn = createEl('button', 'day-all-btn', 'ทุกวัน');
                    allBtn.type = 'button';
                    allBtn.setAttribute('aria-pressed', String(allSelected));

                    const syncMultiCardUI = () => {
                        const curSet = getSelectedDaySet(ev.id);
                        const curCount = curSet ? curSet.size : 0;
                        const isAll = curCount >= evDays.length;
                        const isPartial = curCount > 0 && curCount < evDays.length;

                        input.checked = isAll;
                        input.indeterminate = isPartial;
                        stampText.textContent = isAll ? 'ครบทุกวัน' : (isPartial ? `ไป ${curCount}/${evDays.length} วัน` : 'ครบทุกวัน');
                        allBtn.setAttribute('aria-pressed', String(isAll));

                        dayInputs.forEach(({ chip, dayInput, dayId }) => {
                            const active = Boolean(curSet && curSet.has(dayId));
                            dayInput.checked = active;
                            if (!supportsHasSelector) {
                                chip.classList.toggle('is-checked', active);
                            }
                        });

                        if (!supportsHasSelector) {
                            card.classList.toggle('is-checked', curCount > 0);
                            label.classList.toggle('is-checked', curCount > 0);
                        }

                        state.lastClearedDays = null;
                        saveState();
                        syncSummaryAndCard();
                        updateMonthHeader();
                        if (state.filter === 'checked' && curCount === 0) {
                            renderEventList();
                        }
                    };

                    evDays.forEach((day) => {
                        const active = Boolean(selectedSet && selectedSet.has(day.id));
                        const chip = createEl('label', `day-chip${!supportsHasSelector && active ? ' is-checked' : ''}`);
                        const dayInput = document.createElement('input');
                        dayInput.type = 'checkbox';
                        dayInput.className = 'day-chip-input';
                        dayInput.value = day.id;
                        dayInput.checked = active;

                        const checkIcon = createEl('i', 'fas fa-check day-chip-icon');
                        checkIcon.setAttribute('aria-hidden', 'true');
                        chip.appendChild(dayInput);
                        chip.appendChild(checkIcon);
                        chip.appendChild(document.createTextNode(day.label));

                        dayInput.addEventListener('change', () => {
                            toggleSingleDay(ev, day.id, dayInput.checked);
                            syncMultiCardUI();
                        });

                        dayInputs.push({ chip, dayInput, dayId: day.id });
                        daysBar.appendChild(chip);
                    });

                    allBtn.addEventListener('click', () => {
                        if (isEventFullyChecked(ev)) {
                            clearDaysForEvent(ev);
                        } else {
                            selectAllDaysForEvent(ev);
                        }
                        syncMultiCardUI();
                    });

                    input.addEventListener('change', () => {
                        const curSet = getSelectedDaySet(ev.id);
                        const wasAll = Boolean(curSet && curSet.size >= evDays.length);
                        if (wasAll) {
                            clearDaysForEvent(ev);
                        } else {
                            selectAllDaysForEvent(ev);
                        }
                        syncMultiCardUI();
                    });

                    daysBar.appendChild(allBtn);
                    card.appendChild(daysBar);
                    list.appendChild(card);
                }
            });

            section.appendChild(list);
            frag.appendChild(section);
        });

        container.appendChild(frag);
    }

    function syncSummaryAndCard() {
        const stats = getStats();
        if (dom.heroCount) dom.heroCount.textContent = `${stats.count} / ${stats.total}`;
        if (dom.heroMonths) dom.heroMonths.textContent = `${stats.activeMonths} เดือน`;
        if (dom.progressBadge) dom.progressBadge.textContent = `${stats.pct}% ของทั้งปี`;
        if (dom.filterCheckedCount) dom.filterCheckedCount.textContent = String(stats.count);
        if (dom.mobileDockCount) dom.mobileDockCount.textContent = `${stats.count} / ${stats.total} งาน`;
        if (dom.mobileDockRank) dom.mobileDockRank.textContent = stats.rank.labelTh;

        if (dom.heroRankChip) {
            dom.heroRankChip.style.setProperty('--rank-bg', stats.rank.bg);
            dom.heroRankChip.style.setProperty('--rank-border', stats.rank.border);
            dom.heroRankChip.style.setProperty('--rank-color', stats.rank.color);
        }
        if (dom.heroRankName) dom.heroRankName.textContent = stats.rank.labelTh;
        if (dom.heroRankSub) dom.heroRankSub.textContent = stats.rank.labelEn;

        if (dom.clearAllBtn) {
            dom.clearAllBtn.setAttribute('aria-disabled', String(stats.count === 0));
        }

        dom.formatBtns.forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.dataset.format === state.format));
        });

        dom.showCalendarInputs.forEach((input) => {
            input.checked = state.showCalendar;
            if (!supportsHasSelector) {
                const toggleWrap = input.closest('.card-option-toggle');
                if (toggleWrap) toggleWrap.classList.toggle('is-checked', state.showCalendar);
            }
        });

        if (dom.previewFrame) {
            dom.previewFrame.dataset.format = state.format;
        }

        scheduleCardRender();
    }

    function syncAll() {
        dom.filterBtns.forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.dataset.filter === state.filter));
        });
        renderEventList();
        syncSummaryAndCard();
    }

    /* ============ IMAGE & FONT LOADING ============ */
    function loadImage(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    async function preloadAssets() {
        const fontTasks = [];
        if (document.fonts && typeof document.fonts.load === 'function') {
            fontTasks.push(
                document.fonts.load(`800 64px "Outfit"`),
                document.fonts.load(`600 32px "Mitr"`),
                document.fonts.load(`700 24px "Prompt"`),
                document.fonts.load(`500 20px "Prompt"`),
                document.fonts.ready
            );
        }

        const [profileImg, mascotImg] = await Promise.all([
            loadImage('assets/profile.jpg'),
            loadImage('assets/gift-cat-bunny.png'),
            Promise.allSettled(fontTasks),
        ]);

        assets.profile = profileImg;
        assets.mascot = mascotImg;
        assets.loaded = true;
        assets.fontsReady = true;
        scheduleCardRender();
    }

    /* ============ CANVAS DRAWING HELPERS ============ */
    function roundRectPath(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    function fillRoundRect(ctx, x, y, w, h, r, fill) {
        roundRectPath(ctx, x, y, w, h, r);
        ctx.fillStyle = fill;
        ctx.fill();
    }

    function strokeRoundRect(ctx, x, y, w, h, r, stroke, lineWidth = 2) {
        roundRectPath(ctx, x, y, w, h, r);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
    }

    function segmentText(text) {
        if (!text) return [];
        if (wordSegmenter) {
            return Array.from(wordSegmenter.segment(text), (part) => part.segment);
        }
        return text.split(/(\s+)/).filter(Boolean);
    }

    function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
        const clean = String(text || '').replace(/\s+/g, ' ').trim();
        if (!clean) return [];
        const tokens = segmentText(clean);
        const lines = [];
        let current = '';

        const truncateWithEllipsis = (str) => {
            let out = str.trimEnd();
            while (out.length > 0 && ctx.measureText(`${out}…`).width > maxWidth) {
                const chars = Array.from(out);
                chars.pop();
                out = chars.join('').trimEnd();
            }
            return `${out}…`;
        };

        for (let i = 0; i < tokens.length; i += 1) {
            const token = tokens[i];
            const test = current ? `${current}${token}` : token.trimStart();
            if (ctx.measureText(test).width <= maxWidth) {
                current = test;
                continue;
            }

            if (current.trim()) {
                lines.push(current.trim());
                if (lines.length === maxLines) {
                    lines[maxLines - 1] = truncateWithEllipsis(lines[maxLines - 1]);
                    return lines;
                }
                current = token.trimStart();
            } else {
                // Single token wider than maxWidth — split by grapheme/char
                const chars = Array.from(token);
                let chunk = '';
                for (let c = 0; c < chars.length; c += 1) {
                    const candidate = chunk + chars[c];
                    if (ctx.measureText(candidate).width <= maxWidth || !chunk) {
                        chunk = candidate;
                    } else {
                        lines.push(chunk);
                        if (lines.length === maxLines) {
                            lines[maxLines - 1] = truncateWithEllipsis(lines[maxLines - 1]);
                            return lines;
                        }
                        chunk = chars[c];
                    }
                }
                current = chunk;
            }
        }

        if (current.trim()) {
            lines.push(current.trim());
        }
        return lines.slice(0, maxLines);
    }

    function drawSparkle(ctx, cx, cy, outerR, color, alpha = 1) {
        const innerR = outerR * 0.34;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
            const r = i % 2 === 0 ? outerR : innerR;
            const angle = (Math.PI / 4) * i - Math.PI / 2;
            const px = cx + Math.cos(angle) * r;
            const py = cy + Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawHeart(ctx, cx, cy, size, color, alpha = 1) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        const s = size / 2;
        ctx.moveTo(0, s * 0.72);
        ctx.bezierCurveTo(-s * 1.15, s * 0.1, -s * 1.15, -s * 0.9, 0, -s * 0.25);
        ctx.bezierCurveTo(s * 1.15, -s * 0.9, s * 1.15, s * 0.1, 0, s * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawBird(ctx, x, y, span, color, lineWidth = 3, alpha = 0.24) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + span * 0.25, y - span * 0.28, x + span * 0.5, y - span * 0.08);
        ctx.quadraticCurveTo(x + span * 0.75, y - span * 0.28, x + span, y);
        ctx.stroke();
        ctx.restore();
    }

    function drawCloud(ctx, cx, cy, scale, alpha = 0.55) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.arc(36, -12, 42, 0, Math.PI * 2);
        ctx.arc(82, -2, 34, 0, Math.PI * 2);
        ctx.arc(110, 10, 24, 0, Math.PI * 2);
        ctx.arc(-28, 12, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawWashiTape(ctx, x, y, w, h, angleDeg, color) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((angleDeg * Math.PI) / 180);
        ctx.globalAlpha = 0.85;
        fillRoundRect(ctx, -w / 2, -h / 2, w, h, 6, color);
        // Subtle stripes on tape
        ctx.globalAlpha = 0.28;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        for (let sx = -w / 2 + 12; sx < w / 2; sx += 18) {
            ctx.beginPath();
            ctx.moveTo(sx, -h / 2 + 2);
            ctx.lineTo(sx - 8, h / 2 - 2);
            ctx.stroke();
        }
        ctx.restore();
    }

    /* ============ MAIN CARD RENDERER (SUMMARY-ONLY, POSTER-READABLE) ============ */
    function fitFontSize(ctx, text, { maxWidth, maxSize, minSize, weight = 700, family = FONT_THAI_HEAD }) {
        let size = maxSize;
        while (size > minSize) {
            ctx.font = `${weight} ${size}px ${family}`;
            if (ctx.measureText(text).width <= maxWidth) return size;
            size -= 1;
        }
        return minSize;
    }

    function drawSummaryStatCard(ctx, { x, y, w, h, bg, border, labelColor, valueColor, label, value, isStory }) {
        fillRoundRect(ctx, x, y, w, h, 26, bg);
        strokeRoundRect(ctx, x, y, w, h, 26, border, 2.4);

        const isTall = h >= 185;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const maxLabelSize = isTall ? (isStory ? 30 : 28) : (isStory ? 26 : 24);
        const labelSize = fitFontSize(ctx, label, {
            maxWidth: w - 24,
            maxSize: maxLabelSize,
            minSize: 21,
            weight: 600,
            family: FONT_BODY,
        });
        ctx.font = `600 ${labelSize}px ${FONT_BODY}`;
        ctx.fillStyle = labelColor;
        ctx.fillText(label, x + w / 2, y + h * 0.30);

        const maxTextW = w - 20;
        const maxValSize = isTall ? (isStory ? 46 : 44) : (isStory ? 40 : 37);
        const minValSize = isTall ? (isStory ? 28 : 26) : (isStory ? 25 : 23);
        const fittedSize = fitFontSize(ctx, value, {
            maxWidth: maxTextW,
            maxSize: maxValSize,
            minSize: minValSize,
            weight: 700,
            family: FONT_THAI_HEAD,
        });
        ctx.font = `700 ${fittedSize}px ${FONT_THAI_HEAD}`;
        ctx.fillStyle = valueColor;

        if (ctx.measureText(value).width <= maxTextW) {
            ctx.fillText(value, x + w / 2, y + h * 0.67);
        } else {
            const lines = wrapTextLines(ctx, value, maxTextW, 2);
            const lineH = isStory ? 33 : 29;
            const startY = y + h * 0.57;
            lines.forEach((line, idx) => {
                ctx.fillText(line, x + w / 2, startY + idx * lineH);
            });
        }
    }

    function drawMonthlyStampGrid(ctx, { x, y, w, h, stats, isStory }) {
        fillRoundRect(ctx, x, y, w, h, 30, '#FAF8FF');
        strokeRoundRect(ctx, x, y, w, h, 30, '#DDD6FE', 2.4);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${isStory ? 25 : 23}px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#5B21B6';
        ctx.fillText('2026 PASSPORT STAMPS', x + 26, y + (isStory ? 40 : 36));

        ctx.textAlign = 'right';
        ctx.font = `600 ${isStory ? 24 : 22}px ${FONT_BODY}`;
        ctx.fillStyle = '#6D28D9';
        const monthsRightLabel = stats.activeMonths === 12 ? 'ไปครบทั้ง 12 เดือน!' : `${stats.activeMonths} / 12 เดือน`;
        ctx.fillText(monthsRightLabel, x + w - 26, y + (isStory ? 40 : 36));

        const cols = 6;
        const rows = 2;
        const gridPadX = 22;
        const gapX = 12;
        const gapY = 12;
        const tileW = (w - gridPadX * 2 - gapX * (cols - 1)) / cols;
        const gridTop = y + (isStory ? 74 : 66);
        const availH = h - (isStory ? 74 : 66) - 22;
        const tileH = (availH - gapY * (rows - 1)) / rows;

        const activePalette = [
            { bg: '#0EA5E9', border: '#0284C7' },
            { bg: '#8B5CF6', border: '#7C3AED' },
            { bg: '#EC4899', border: '#C81E6E' },
        ];

        for (let i = 0; i < 12; i += 1) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const tx = x + gridPadX + col * (tileW + gapX);
            const ty = gridTop + row * (tileH + gapY);
            const mc = stats.monthCounts[i];
            const mInfo = MONTH_MAP.get(i + 1) || { shortTh: `${i + 1}` };
            const isActive = mc > 0;
            const tone = activePalette[i % activePalette.length];

            fillRoundRect(ctx, tx, ty, tileW, tileH, 22, isActive ? tone.bg : '#FFFFFF');
            strokeRoundRect(ctx, tx, ty, tileW, tileH, 22, isActive ? tone.border : '#CBD5E1', 2);

            if (isActive) {
                ctx.save();
                ctx.setLineDash([6, 5]);
                strokeRoundRect(ctx, tx + 6, ty + 6, tileW - 12, tileH - 12, 17, 'rgba(255,255,255,0.48)', 1.8);
                ctx.restore();

                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = `700 ${isStory ? 34 : 29}px ${FONT_THAI_HEAD}`;
                ctx.fillStyle = '#FFFFFF';
                ctx.fillText(mInfo.shortTh, tx + tileW / 2, ty + tileH * 0.36);

                // Inline mini white heart + bold count
                const countLabel = `${mc} งาน`;
                const cSize = isStory ? 27 : 23;
                ctx.font = `700 ${cSize}px ${FONT_BODY}`;
                const cw = ctx.measureText(countLabel).width;
                const heartSize = isStory ? 18 : 15;
                const totalW = heartSize + 7 + cw;
                const startX = tx + tileW / 2 - totalW / 2;
                const rowCY = ty + tileH * 0.72;
                drawHeart(ctx, startX + heartSize / 2, rowCY + 1, heartSize, '#FFFFFF', 0.95);
                ctx.textAlign = 'left';
                ctx.fillText(countLabel, startX + heartSize + 7, rowCY + 1);
            } else {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = `600 ${isStory ? 30 : 26}px ${FONT_BODY}`;
                ctx.fillStyle = '#475569';
                ctx.fillText(mInfo.shortTh, tx + tileW / 2, ty + tileH * 0.43);

                ctx.font = `700 ${isStory ? 24 : 21}px ${FONT_DISPLAY}`;
                ctx.fillStyle = '#CBD5E1';
                ctx.fillText('—', tx + tileW / 2, ty + tileH * 0.73);
            }
        }
    }

    function drawRankTagPill(ctx, { rank, x, y, h, isStory, align = 'left', maxWidth = 460 }) {
        const padX = isStory ? 28 : 24;
        const maxLabelW = Math.max(100, maxWidth - padX * 2);
        const fittedSize = fitFontSize(ctx, rank.labelTh, {
            maxWidth: maxLabelW,
            maxSize: isStory ? 30 : 26,
            minSize: isStory ? 22 : 19,
            weight: 700,
            family: FONT_THAI_HEAD,
        });
        ctx.font = `700 ${fittedSize}px ${FONT_THAI_HEAD}`;
        const label = wrapTextLines(ctx, rank.labelTh, maxLabelW, 1)[0] || rank.labelTh;
        const textW = ctx.measureText(label).width;
        const pillW = Math.min(maxWidth, textW + padX * 2);
        const pillX = align === 'right' ? x - pillW : (align === 'center' ? x - pillW / 2 : x);

        fillRoundRect(ctx, pillX, y, pillW, h, h / 2, rank.bg);
        strokeRoundRect(ctx, pillX, y, pillW, h, h / 2, rank.border, 2.4);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rank.color;
        ctx.fillText(label, pillX + pillW / 2, y + h / 2 + 1);
    }

    function renderWrappedCard(canvas, format = state.format) {
        if (!canvas) return;
        const dims = CANVAS_DIMS[format] || CANVAS_DIMS.feed;
        const W = dims.width;
        const H = dims.height;
        const isStory = format === 'story';

        if (canvas.width !== W || canvas.height !== H) {
            canvas.width = W;
            canvas.height = H;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const stats = getStats();
        const fanName = state.fanName.trim();
        const showCal = state.showCalendar !== false;

        // 1. Pastel sky-lavender-blush backdrop
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#DFF3FF');
        bgGrad.addColorStop(0.38, '#EEF2FF');
        bgGrad.addColorStop(0.72, '#FFF0F7');
        bgGrad.addColorStop(1, '#E0F2FE');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // Soft glowing corner washes
        const washTop = ctx.createRadialGradient(180, 120, 20, 180, 120, 480);
        washTop.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
        washTop.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = washTop;
        ctx.fillRect(0, 0, W, H);

        const washBot = ctx.createRadialGradient(W - 140, H - 180, 20, W - 140, H - 180, 520);
        washBot.addColorStop(0, 'rgba(244, 114, 182, 0.24)');
        washBot.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = washBot;
        ctx.fillRect(0, 0, W, H);

        // Subtle scrapbook dot grid
        ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
        for (let dy = 24; dy < H; dy += 36) {
            for (let dx = 24; dx < W; dx += 36) {
                ctx.beginPath();
                ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Background clouds & Wataridori birds
        drawCloud(ctx, 130, isStory ? (showCal ? 95 : 145) : 42, 0.9, 0.65);
        drawCloud(ctx, W - 210, isStory ? (showCal ? 1820 : 1775) : H - 40, 1.05, 0.62);
        if (isStory) {
            drawBird(ctx, 790, showCal ? 82 : 145, 46, '#0284C7', 3, 0.28);
            drawBird(ctx, 855, showCal ? 62 : 125, 34, '#EC4899', 2.5, 0.24);
            drawSparkle(ctx, 120, showCal ? 1820 : 1775, 16, '#F59E0B', 0.65);
            drawHeart(ctx, 945, showCal ? 1815 : 1770, 28, '#F472B6', 0.55);
        }

        // 2. Main Keepsake Diary Card (wider interior for poster-readable text)
        const cardX = 36;
        const cardY = showCal ? (isStory ? 116 : 36) : (isStory ? 290 : 75);
        const cardW = W - 72; // 1008
        const cardH = showCal ? (isStory ? 1660 : 1278) : (isStory ? 1340 : 1200);

        ctx.save();
        ctx.shadowColor = 'rgba(14, 116, 198, 0.16)';
        ctx.shadowBlur = 42;
        ctx.shadowOffsetY = 18;
        fillRoundRect(ctx, cardX, cardY, cardW, cardH, 46, '#FFFFFF');
        ctx.restore();

        strokeRoundRect(ctx, cardX, cardY, cardW, cardH, 46, '#BAE6FD', 3.5);

        // Dashed cute inner stitching
        ctx.save();
        ctx.setLineDash([12, 10]);
        strokeRoundRect(ctx, cardX + 16, cardY + 16, cardW - 32, cardH - 32, 34, '#F9A8D4', 2.4);
        ctx.restore();

        // Corner washi-tape strips
        drawWashiTape(ctx, cardX + 94, cardY + 8, 128, 32, -16, '#7DD3FC');
        drawWashiTape(ctx, cardX + cardW - 94, cardY + 8, 128, 32, 15, '#F9A8D4');

        // Soft decorative sparkles, hearts & birds inside card upper zone
        drawBird(ctx, cardX + 110, cardY + (isStory ? 128 : 112), 46, '#0EA5E9', 2.6, 0.25);
        drawBird(ctx, cardX + 178, cardY + (isStory ? 106 : 92), 32, '#9333EA', 2.2, 0.22);
        drawBird(ctx, cardX + cardW - 204, cardY + (isStory ? 132 : 116), 44, '#EC4899', 2.5, 0.22);
        drawSparkle(ctx, cardX + 168, cardY + (isStory ? 256 : 204), 18, '#FBBF24', 0.85);
        drawSparkle(ctx, cardX + cardW - 144, cardY + (isStory ? 242 : 192), 16, '#0EA5E9', 0.78);
        drawHeart(ctx, cardX + cardW - 118, cardY + (isStory ? 190 : 148), 24, '#F472B6', 0.65);
        drawHeart(ctx, cardX + 118, cardY + (isStory ? 212 : 166), 20, '#A78BFA', 0.62);

        const padX = cardX + 40; // 76
        const innerW = cardW - 80; // 928
        const centerX = W / 2;

        // 3. Centered Hero Header (Portrait + Sticker + Title + Fan Ribbon)
        const avatarR = showCal ? (isStory ? 118 : 86) : (isStory ? 128 : 112);
        const avatarCX = centerX;
        const avatarCY = cardY + (showCal ? (isStory ? 184 : 130) : (isStory ? 198 : 172));

        const ringGrad = ctx.createLinearGradient(
            avatarCX - avatarR,
            avatarCY - avatarR,
            avatarCX + avatarR,
            avatarCY + avatarR
        );
        ringGrad.addColorStop(0, '#0EA5E9');
        ringGrad.addColorStop(0.5, '#8B5CF6');
        ringGrad.addColorStop(1, '#EC4899');
        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR + 9, 0, Math.PI * 2);
        ctx.fillStyle = ringGrad;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR + 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR - 2, 0, Math.PI * 2);
        ctx.clip();
        if (assets.profile) {
            const iw = assets.profile.naturalWidth || assets.profile.width;
            const ih = assets.profile.naturalHeight || assets.profile.height;
            const sx = iw * 0.12;
            const sy = ih * 0.02;
            const sw = iw * 0.82;
            const sh = ih * 0.82;
            ctx.drawImage(
                assets.profile,
                sx,
                sy,
                sw,
                sh,
                avatarCX - avatarR,
                avatarCY - avatarR,
                avatarR * 2,
                avatarR * 2
            );
        } else {
            ctx.fillStyle = '#E0F2FE';
            ctx.fillRect(avatarCX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
            ctx.fillStyle = '#0369A1';
            ctx.font = `800 64px ${FONT_DISPLAY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('L', avatarCX, avatarCY + 4);
        }
        ctx.restore();

        // Overlapping Cat-Bunny Mascot Sticker
        const stSize = showCal ? (isStory ? 102 : 78) : (isStory ? 110 : 96);
        const stCX = avatarCX + avatarR * 0.72;
        const stCY = avatarCY + avatarR * 0.66;
        ctx.save();
        ctx.translate(stCX, stCY);
        ctx.rotate((9 * Math.PI) / 180);
        ctx.shadowColor = 'rgba(200, 30, 110, 0.22)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(0, 0, stSize / 2 + 5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(stCX, stCY);
        ctx.rotate((9 * Math.PI) / 180);
        ctx.beginPath();
        ctx.arc(0, 0, stSize / 2 + 5, 0, Math.PI * 2);
        ctx.strokeStyle = '#FBCFE8';
        ctx.lineWidth = 3.2;
        ctx.stroke();
        if (assets.mascot) {
            ctx.drawImage(assets.mascot, -stSize * 0.44, -stSize * 0.44, stSize * 0.88, stSize * 0.88);
        } else {
            drawHeart(ctx, 0, 0, 34, '#C81E6E', 1);
        }
        ctx.restore();

        // Centered Headline: "My 2026 with L"
        const titleY = cardY + (showCal ? (isStory ? 402 : 300) : (isStory ? 436 : 384));
        const titleSize = showCal ? (isStory ? 86 : 72) : (isStory ? 90 : 84);
        ctx.font = `800 ${titleSize}px ${FONT_DISPLAY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const p1 = 'My ';
        const p2 = '2026';
        const p3 = ' with L';
        const w1 = ctx.measureText(p1).width;
        const w2 = ctx.measureText(p2).width;
        const w3 = ctx.measureText(p3).width;
        const titleStartX = centerX - (w1 + w2 + w3) / 2;
        ctx.fillStyle = '#16243D';
        ctx.fillText(p1, titleStartX, titleY);
        ctx.fillStyle = '#C81E6E';
        ctx.fillText(p2, titleStartX + w1, titleY);
        ctx.fillStyle = '#16243D';
        ctx.fillText(p3, titleStartX + w1 + w2, titleY);

        // Centered Fan Name Ribbon
        const fanText = fanName || 'ผู้ประสบภัยพิบัติ · L’s Fan';
        const fanY = cardY + (showCal ? (isStory ? 436 : 322) : (isStory ? 470 : 416));
        const fanH = showCal ? (isStory ? 58 : 52) : (isStory ? 62 : 58);
        const fanMaxSize = showCal ? (isStory ? 32 : 28) : (isStory ? 34 : 31);
        const fanSize = fitFontSize(ctx, fanText, {
            maxWidth: innerW - 140,
            maxSize: fanMaxSize,
            minSize: isStory ? 22 : 20,
            weight: 600,
            family: FONT_THAI_HEAD,
        });
        ctx.font = `600 ${fanSize}px ${FONT_THAI_HEAD}`;
        const clippedFan = wrapTextLines(ctx, fanText, innerW - 140, 1)[0] || fanText;
        const fanW = Math.min(innerW - 80, Math.max(260, ctx.measureText(clippedFan).width + 82));
        const fanX = centerX - fanW / 2;
        fillRoundRect(ctx, fanX, fanY, fanW, fanH, fanH / 2, '#FCE7F3');
        strokeRoundRect(ctx, fanX, fanY, fanW, fanH, fanH / 2, '#F9A8D4', 2.4);
        drawHeart(ctx, fanX + 30, fanY + fanH / 2 + 1, isStory ? 22 : 20, '#C81E6E', 1);
        ctx.fillStyle = '#9D174D';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clippedFan, fanX + fanW / 2 + 16, fanY + fanH / 2 + 1);

        // Compute Summary Highlight Strings (shared by Feed & Story)
        const summaryCards = [
            {
                bg: '#F0F9FF',
                border: '#BAE6FD',
                labelColor: '#0369A1',
                valueColor: '#075985',
                label: 'เดือนที่ได้เจอกัน',
                value: `${stats.activeMonths} / 12 เดือน`,
                sub: null,
            },
            {
                bg: '#FFF5FA',
                border: '#FBCFE8',
                labelColor: '#9D174D',
                valueColor: '#BE185D',
                label: 'เดือนที่เจอบ่อยสุด',
                value: stats.topMonth ? `${stats.topMonth.shortTh} (${stats.topMonthCount} งาน)` : '—',
                sub: null,
            },
            {
                bg: '#F5F3FF',
                border: '#DDD6FE',
                labelColor: '#5B21B6',
                valueColor: '#6D28D9',
                label: 'ครั้งแรก – ล่าสุด',
                value: stats.count === 0
                    ? 'เจอกันปี 2027!'
                    : !stats.lastDay || stats.firstDay.id === stats.lastDay.id
                        ? stats.firstDay.label
                        : `${stats.firstDay.label} – ${stats.lastDay.label}`,
                sub: null,
            },
        ];

        const cheerLine = stats.count === 0
            ? 'ส่งกำลังใจให้แอลตลอดปี 2026!'
            : stats.totalDays > stats.count
                ? `ไปเจอแอลมา ${stats.count} งาน (รวม ${stats.totalDays} วัน) ในปี 2026!`
                : `ไปเจอแอลมาทั้งหมด ${stats.count} งานในปี 2026!`;

        if (!showCal && !isStory) {
            // === FEED (4:5) NO-CALENDAR COMPACT POSTER LAYOUT ===
            const heroY = cardY + 506;
            const heroH = 350;
            const heroGrad = ctx.createLinearGradient(padX, heroY, padX + innerW, heroY + heroH);
            heroGrad.addColorStop(0, '#F0F9FF');
            heroGrad.addColorStop(1, '#FFF5FA');
            fillRoundRect(ctx, padX, heroY, innerW, heroH, 36, heroGrad);
            strokeRoundRect(ctx, padX, heroY, innerW, heroH, 36, '#BAE6FD', 2.8);

            ctx.textBaseline = 'alphabetic';
            ctx.font = `800 144px ${FONT_DISPLAY}`;
            const numText = String(stats.count);
            const numW = ctx.measureText(numText).width;
            ctx.font = `600 48px ${FONT_THAI_HEAD}`;
            const denText = ` / ${stats.total} งาน`;
            const denW = ctx.measureText(denText).width;
            const totalTextX = centerX - (numW + denW) / 2;

            ctx.textAlign = 'left';
            ctx.font = `800 144px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#16243D';
            ctx.fillText(numText, totalTextX, heroY + 128);
            ctx.font = `600 48px ${FONT_THAI_HEAD}`;
            ctx.fillStyle = '#0369A1';
            ctx.fillText(denText, totalTextX + numW, heroY + 118);

            drawRankTagPill(ctx, {
                rank: stats.rank,
                x: centerX,
                y: heroY + 154,
                h: 64,
                isStory: true,
                align: 'center',
                maxWidth: 560,
            });

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const cSize = fitFontSize(ctx, cheerLine, {
                maxWidth: innerW - 76,
                maxSize: 26,
                minSize: 21,
                weight: 600,
                family: FONT_BODY,
            });
            ctx.font = `600 ${cSize}px ${FONT_BODY}`;
            ctx.fillStyle = '#334155';
            ctx.fillText(cheerLine, centerX, heroY + 252);

            const barX = padX + 44;
            const barY = heroY + 288;
            const barW = innerW - 204;
            const barH = 32;
            fillRoundRect(ctx, barX, barY, barW, barH, 16, '#DBEAFE');
            if (stats.pct > 0) {
                const fillW = Math.max(barH, (barW * Math.min(100, stats.pct)) / 100);
                const progGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
                progGrad.addColorStop(0, '#0EA5E9');
                progGrad.addColorStop(0.55, '#8B5CF6');
                progGrad.addColorStop(1, '#EC4899');
                fillRoundRect(ctx, barX, barY, fillW, barH, 16, progGrad);
            }
            ctx.font = `800 38px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#C81E6E';
            ctx.textAlign = 'right';
            ctx.fillText(`${stats.pct}%`, padX + innerW - 40, barY + barH / 2 + 1);

            const rowY = cardY + 888;
            const rowH = 206;
            const cardGap = 14;
            const miniW = (innerW - cardGap * 2) / 3; // 300
            summaryCards.forEach((item, idx) => {
                drawSummaryStatCard(ctx, {
                    x: padX + idx * (miniW + cardGap),
                    y: rowY,
                    w: miniW,
                    h: rowH,
                    isStory: false,
                    ...item,
                });
            });
        } else if (!showCal && isStory) {
            // === STORY (9:16) NO-CALENDAR COMPACT POSTER LAYOUT ===
            const attY = cardY + 572;
            const attH = 382;
            const attGrad = ctx.createLinearGradient(padX, attY, padX + innerW, attY + attH);
            attGrad.addColorStop(0, '#F0F9FF');
            attGrad.addColorStop(1, '#FFF5FA');
            fillRoundRect(ctx, padX, attY, innerW, attH, 38, attGrad);
            strokeRoundRect(ctx, padX, attY, innerW, attH, 38, '#BAE6FD', 2.8);

            ctx.textBaseline = 'alphabetic';
            ctx.font = `800 156px ${FONT_DISPLAY}`;
            const numText = String(stats.count);
            const numW = ctx.measureText(numText).width;
            ctx.font = `600 50px ${FONT_THAI_HEAD}`;
            const denText = ` / ${stats.total} งาน`;
            const denW = ctx.measureText(denText).width;
            const totalTextX = centerX - (numW + denW) / 2;

            ctx.textAlign = 'left';
            ctx.font = `800 156px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#16243D';
            ctx.fillText(numText, totalTextX, attY + 140);
            ctx.font = `600 50px ${FONT_THAI_HEAD}`;
            ctx.fillStyle = '#0369A1';
            ctx.fillText(denText, totalTextX + numW, attY + 128);

            drawRankTagPill(ctx, {
                rank: stats.rank,
                x: centerX,
                y: attY + 168,
                h: 68,
                isStory: true,
                align: 'center',
                maxWidth: 600,
            });

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const scSize = fitFontSize(ctx, cheerLine, {
                maxWidth: innerW - 76,
                maxSize: 28,
                minSize: 22,
                weight: 600,
                family: FONT_BODY,
            });
            ctx.font = `600 ${scSize}px ${FONT_BODY}`;
            ctx.fillStyle = '#334155';
            ctx.fillText(cheerLine, centerX, attY + 276);

            const sBarX = padX + 48;
            const sBarY = attY + 316;
            const sBarW = innerW - 210;
            const sBarH = 34;
            fillRoundRect(ctx, sBarX, sBarY, sBarW, sBarH, 17, '#DBEAFE');
            if (stats.pct > 0) {
                const fillW = Math.max(sBarH, (sBarW * Math.min(100, stats.pct)) / 100);
                const progGrad = ctx.createLinearGradient(sBarX, sBarY, sBarX + sBarW, sBarY);
                progGrad.addColorStop(0, '#0EA5E9');
                progGrad.addColorStop(0.55, '#8B5CF6');
                progGrad.addColorStop(1, '#EC4899');
                fillRoundRect(ctx, sBarX, sBarY, fillW, sBarH, 17, progGrad);
            }
            ctx.font = `800 40px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#C81E6E';
            ctx.textAlign = 'right';
            ctx.fillText(`${stats.pct}%`, padX + innerW - 44, sBarY + sBarH / 2 + 1);

            const rowY = cardY + 992;
            const rowH = 232;
            const cardGap = 14;
            const miniW = (innerW - cardGap * 2) / 3; // 300
            summaryCards.forEach((item, idx) => {
                drawSummaryStatCard(ctx, {
                    x: padX + idx * (miniW + cardGap),
                    y: rowY,
                    w: miniW,
                    h: rowH,
                    isStory: true,
                    ...item,
                });
            });
        } else if (!isStory) {
            // === FEED (4:5) POSTER-READABLE SUMMARY LAYOUT ===
            const heroY = cardY + 402;
            const heroH = 256;
            const heroGrad = ctx.createLinearGradient(padX, heroY, padX + innerW, heroY + heroH);
            heroGrad.addColorStop(0, '#F0F9FF');
            heroGrad.addColorStop(1, '#FFF5FA');
            fillRoundRect(ctx, padX, heroY, innerW, heroH, 34, heroGrad);
            strokeRoundRect(ctx, padX, heroY, innerW, heroH, 34, '#BAE6FD', 2.6);

            // Top row: Big X / 43 งาน on left + Compact Cute Rank Tag Pill on right
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.font = `800 112px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#16243D';
            const countStr = String(stats.count);
            ctx.fillText(countStr, padX + 36, heroY + 112);
            const cw = ctx.measureText(countStr).width;

            ctx.font = `600 38px ${FONT_THAI_HEAD}`;
            ctx.fillStyle = '#0369A1';
            ctx.fillText(`/ ${stats.total} งาน`, padX + 50 + cw, heroY + 104);

            drawRankTagPill(ctx, {
                rank: stats.rank,
                x: padX + innerW - 32,
                y: heroY + 44,
                h: 58,
                isStory: false,
                align: 'right',
                maxWidth: 430,
            });

            // Middle: bold cheer line
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const cSize = fitFontSize(ctx, cheerLine, {
                maxWidth: innerW - 76,
                maxSize: 24,
                minSize: 20,
                weight: 600,
                family: FONT_BODY,
            });
            ctx.font = `600 ${cSize}px ${FONT_BODY}`;
            ctx.fillStyle = '#334155';
            ctx.fillText(cheerLine, padX + 38, heroY + 150);

            // Bottom: Full-width progress bar + %
            const barX = padX + 38;
            const barY = heroY + 186;
            const barW = innerW - 190;
            const barH = 28;
            fillRoundRect(ctx, barX, barY, barW, barH, 14, '#DBEAFE');
            if (stats.pct > 0) {
                const fillW = Math.max(barH, (barW * Math.min(100, stats.pct)) / 100);
                const progGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
                progGrad.addColorStop(0, '#0EA5E9');
                progGrad.addColorStop(0.55, '#8B5CF6');
                progGrad.addColorStop(1, '#EC4899');
                fillRoundRect(ctx, barX, barY, fillW, barH, 14, progGrad);
            }
            ctx.font = `800 36px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#C81E6E';
            ctx.textAlign = 'right';
            ctx.fillText(`${stats.pct}%`, padX + innerW - 34, barY + barH / 2 + 1);

            // 3 Airy Highlight Cards
            const rowY = cardY + 682;
            const rowH = 144;
            const cardGap = 14;
            const miniW = (innerW - cardGap * 2) / 3; // 300
            summaryCards.forEach((item, idx) => {
                drawSummaryStatCard(ctx, {
                    x: padX + idx * (miniW + cardGap),
                    y: rowY,
                    w: miniW,
                    h: rowH,
                    isStory: false,
                    ...item,
                });
            });

            // 12-Month Passport Stamp Grid (2×6)
            drawMonthlyStampGrid(ctx, {
                x: padX,
                y: cardY + 850,
                w: innerW,
                h: 342,
                stats,
                isStory: false,
            });
        } else {
            // === STORY (9:16) POSTER-READABLE SUMMARY LAYOUT ===
            const attY = cardY + 536;
            const attH = 324;
            const attGrad = ctx.createLinearGradient(padX, attY, padX + innerW, attY + attH);
            attGrad.addColorStop(0, '#F0F9FF');
            attGrad.addColorStop(1, '#FFF5FA');
            fillRoundRect(ctx, padX, attY, innerW, attH, 36, attGrad);
            strokeRoundRect(ctx, padX, attY, innerW, attH, 36, '#BAE6FD', 2.8);

            ctx.textBaseline = 'alphabetic';
            ctx.font = `800 136px ${FONT_DISPLAY}`;
            const numText = String(stats.count);
            const numW = ctx.measureText(numText).width;
            ctx.font = `600 46px ${FONT_THAI_HEAD}`;
            const denText = ` / ${stats.total} งาน`;
            const denW = ctx.measureText(denText).width;
            const totalTextX = centerX - (numW + denW) / 2;

            ctx.textAlign = 'left';
            ctx.font = `800 136px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#16243D';
            ctx.fillText(numText, totalTextX, attY + 124);
            ctx.font = `600 46px ${FONT_THAI_HEAD}`;
            ctx.fillStyle = '#0369A1';
            ctx.fillText(denText, totalTextX + numW, attY + 114);

            // Compact Cute Rank Tag Pill centered right below count
            drawRankTagPill(ctx, {
                rank: stats.rank,
                x: centerX,
                y: attY + 142,
                h: 64,
                isStory: true,
                align: 'center',
                maxWidth: 580,
            });

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const scSize = fitFontSize(ctx, cheerLine, {
                maxWidth: innerW - 76,
                maxSize: 26,
                minSize: 21,
                weight: 600,
                family: FONT_BODY,
            });
            ctx.font = `600 ${scSize}px ${FONT_BODY}`;
            ctx.fillStyle = '#334155';
            ctx.fillText(cheerLine, centerX, attY + 230);

            const sBarX = padX + 48;
            const sBarY = attY + 260;
            const sBarW = innerW - 210;
            const sBarH = 30;
            fillRoundRect(ctx, sBarX, sBarY, sBarW, sBarH, 15, '#DBEAFE');
            if (stats.pct > 0) {
                const fillW = Math.max(sBarH, (sBarW * Math.min(100, stats.pct)) / 100);
                const progGrad = ctx.createLinearGradient(sBarX, sBarY, sBarX + sBarW, sBarY);
                progGrad.addColorStop(0, '#0EA5E9');
                progGrad.addColorStop(0.55, '#8B5CF6');
                progGrad.addColorStop(1, '#EC4899');
                fillRoundRect(ctx, sBarX, sBarY, fillW, sBarH, 15, progGrad);
            }
            ctx.font = `800 38px ${FONT_DISPLAY}`;
            ctx.fillStyle = '#C81E6E';
            ctx.textAlign = 'right';
            ctx.fillText(`${stats.pct}%`, padX + innerW - 44, sBarY + sBarH / 2 + 1);

            // 3 Generous Summary Highlight Cards
            const rowY = cardY + 894;
            const rowH = 172;
            const cardGap = 14;
            const miniW = (innerW - cardGap * 2) / 3; // 300
            summaryCards.forEach((item, idx) => {
                drawSummaryStatCard(ctx, {
                    x: padX + idx * (miniW + cardGap),
                    y: rowY,
                    w: miniW,
                    h: rowH,
                    isStory: true,
                    ...item,
                });
            });

            // 12-Month Passport Stamp Grid (2×6)
            drawMonthlyStampGrid(ctx, {
                x: padX,
                y: cardY + 1100,
                w: innerW,
                h: 466,
                stats,
                isStory: true,
            });
        }

        // 7. Footer Stamp (clear above inner dashed stitching at cardY + cardH - 16)
        const footerH = showCal ? (isStory ? 72 : 68) : (isStory ? 76 : 72);
        const footY = cardY + cardH - footerH;
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(padX, footY);
        ctx.lineTo(padX + innerW, footY);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${isStory ? 22 : 21}px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#64748B';
        ctx.fillText('with-l.vercel.app/wrapped', W / 2, footY + (footerH - 16) / 2);

        state.hasRenderedOnce = true;
    }

    function scheduleCardRender() {
        const token = ++renderToken;
        requestAnimationFrame(() => {
            if (token !== renderToken) return;
            renderWrappedCard(dom.canvas, state.format);
            if (dom.previewDialog && dom.previewDialog.open && dom.dialogPreviewImg) {
                syncDialogImage();
            }
        });
    }

    function syncDialogImage() {
        if (!dom.canvas || !dom.dialogPreviewImg) return;
        const dims = CANVAS_DIMS[state.format] || CANVAS_DIMS.feed;
        dom.dialogPreviewImg.width = dims.width;
        dom.dialogPreviewImg.height = dims.height;
        try {
            dom.dialogPreviewImg.src = dom.canvas.toDataURL('image/png');
        } catch {
            // Tainted canvas fallback handled during export
        }
    }

    /* ============ EXPORT / SHARE / COPY ============ */
    function getExportFilename() {
        const dims = CANVAS_DIMS[state.format] || CANVAS_DIMS.feed;
        return `L-Wrapped-2026-${dims.fileSuffix}.png`;
    }

    function canvasToPngBlob() {
        renderWrappedCard(dom.canvas, state.format);
        return new Promise((resolve, reject) => {
            try {
                dom.canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('PNG blob generation failed'));
                }, 'image/png');
            } catch (err) {
                reject(err);
            }
        });
    }

    function triggerDownloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    async function handleDownload() {
        try {
            const blob = await canvasToPngBlob();
            triggerDownloadBlob(blob, getExportFilename());
            showStatus(`บันทึกรูป ${getExportFilename()} เรียบร้อยแล้ว!`);
        } catch (err) {
            const isSecurity = err && err.name === 'SecurityError';
            showStatus(
                isSecurity
                    ? 'เบราว์เซอร์บล็อกการบันทึกภาพเมื่อเปิดจาก file:// กรุณาเปิดผ่านเว็บเซิร์ฟเวอร์'
                    : 'ไม่สามารถบันทึกรูปได้ในขณะนี้ กรุณาลองอีกครั้ง',
                { isError: true }
            );
        }
    }

    async function handleShare() {
        try {
            const blob = await canvasToPngBlob();
            const filename = getExportFilename();
            const file = new File([blob], filename, { type: 'image/png' });
            const stats = getStats();
            const shareData = {
                title: 'L Wrapped 2026 · L BNK48',
                text: `ปี 2026 นี้ฉันไปงานแอลมา ${stats.count} งาน! (${stats.rank.labelTh}) #LBNK48 #ผู้ประสบภัยพิบัติครับจ้า`,
                files: [file],
            };

            if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
                await navigator.share(shareData);
                showStatus('แชร์การ์ด L Wrapped 2026 เรียบร้อยแล้ว!');
            } else {
                triggerDownloadBlob(blob, filename);
                showStatus('อุปกรณ์นี้ไม่รองรับแชร์ไฟล์โดยตรง เลยบันทึกรูปภาพให้แทนแล้วนะ!');
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            showStatus('ไม่สามารถแชร์ได้ในขณะนี้ ลองกดบันทึกรูปภาพแทนได้เลย', { isError: true });
        }
    }

    async function handleCopyImage() {
        if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
            showStatus('เบราว์เซอร์นี้ไม่รองรับการคัดลอกรูปภาพ กดบันทึกรูปได้เลยนะ', { isError: true });
            return;
        }
        try {
            // Pass Promise directly so iOS/macOS Safari keeps the user gesture active
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToPngBlob() })]);
            showStatus('คัดลอกรูปภาพลงคลิปบอร์ดแล้ว! วางในแชตหรือ X ได้เลย');
        } catch {
            try {
                const blob = await canvasToPngBlob();
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                showStatus('คัดลอกรูปภาพลงคลิปบอร์ดแล้ว! วางในแชตหรือ X ได้เลย');
            } catch {
                showStatus('คัดลอกรูปภาพไม่สำเร็จ ลองกดบันทึกรูปภาพแทนได้เลย', { isError: true });
            }
        }
    }

    /* ============ FALLBACKS (MODERN WEB GUIDANCE) ============ */
    function initToolbarFocusFallback() {
        const bar = dom.toolbar;
        if (!bar || 'focusGroup' in HTMLElement.prototype) return;

        const items = Array.from(bar.querySelectorAll('button'));
        if (items.length === 0) return;

        items.forEach((b, i) => { b.tabIndex = i === 0 ? 0 : -1; });
        bar.addEventListener('focusin', ({ target }) => {
            if (items.includes(target)) {
                items.forEach((b) => { b.tabIndex = b === target ? 0 : -1; });
            }
        });
        bar.addEventListener('keydown', (event) => {
            const currentIdx = items.indexOf(document.activeElement);
            if (currentIdx === -1) return;
            const rtl = getComputedStyle(bar).direction === 'rtl';
            const steps = {
                ArrowRight: rtl ? -1 : 1,
                ArrowLeft: rtl ? 1 : -1,
            };
            let nextIdx = null;
            if (event.key in steps) {
                nextIdx = (currentIdx + steps[event.key] + items.length) % items.length;
            } else if (event.key === 'Home') {
                nextIdx = 0;
            } else if (event.key === 'End') {
                nextIdx = items.length - 1;
            }
            if (nextIdx !== null) {
                event.preventDefault();
                items[nextIdx].focus();
            }
        });
    }

    function initDialogLightDismissFallback() {
        if ('closedBy' in HTMLDialogElement.prototype) return;
        const outside = (e, dialog) => {
            const r = dialog.getBoundingClientRect();
            return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = outside(e, dialog);
            });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && outside(e, dialog)) dialog.close();
            });
        });
    }

    /* ============ EVENT LISTENERS ============ */
    function openPreviewDialog() {
        if (!dom.previewDialog) return;
        renderWrappedCard(dom.canvas, state.format);
        syncDialogImage();
        dom.previewDialog.showModal();
    }

    function initListeners() {
        // Search
        if (dom.searchInput) {
            dom.searchInput.addEventListener('input', () => {
                state.search = dom.searchInput.value;
                if (dom.searchClearBtn) {
                    dom.searchClearBtn.hidden = !state.search.trim();
                }
                renderEventList();
            });
        }
        if (dom.searchClearBtn && dom.searchInput) {
            dom.searchClearBtn.addEventListener('click', () => {
                state.search = '';
                dom.searchInput.value = '';
                dom.searchClearBtn.hidden = true;
                dom.searchInput.focus();
                renderEventList();
            });
        }

        // Filter pills
        dom.filterBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                state.filter = btn.dataset.filter || 'all';
                dom.filterBtns.forEach((b) => {
                    b.setAttribute('aria-pressed', String(b === btn));
                });
                renderEventList();
            });
        });

        // Reset filters
        if (dom.resetFiltersBtn) {
            dom.resetFiltersBtn.addEventListener('click', () => {
                state.filter = 'all';
                state.search = '';
                if (dom.searchInput) dom.searchInput.value = '';
                if (dom.searchClearBtn) dom.searchClearBtn.hidden = true;
                syncAll();
            });
        }

        // Select visible
        if (dom.selectVisibleBtn) {
            dom.selectVisibleBtn.addEventListener('click', () => {
                const visible = getFilteredEvents();
                visible.forEach((ev) => selectAllDaysForEvent(ev));
                state.lastClearedDays = null;
                saveState();
                syncAll();
                showStatus(`เลือกแล้ว ${visible.length} งานที่แสดงอยู่`);
            });
        }

        // Clear all (with Undo)
        if (dom.clearAllBtn) {
            dom.clearAllBtn.addEventListener('click', () => {
                if (dom.clearAllBtn.getAttribute('aria-disabled') === 'true') return;
                if (state.checkedDays.size === 0) return;
                state.lastClearedDays = new Map();
                state.checkedDays.forEach((set, id) => {
                    state.lastClearedDays.set(id, new Set(set));
                });
                state.checkedDays.clear();
                saveState();
                syncAll();
                showStatus('ล้างรายการที่ติ๊กไว้ทั้งหมดแล้ว', { showUndo: true, persist: true });
            });
        }

        if (dom.undoClearBtn) {
            dom.undoClearBtn.addEventListener('click', () => {
                if (!(state.lastClearedDays instanceof Map)) return;
                state.lastClearedDays.forEach((set, id) => {
                    state.checkedDays.set(id, new Set(set));
                });
                state.lastClearedDays = null;
                saveState();
                syncAll();
                showStatus('กู้คืนรายการที่ติ๊กไว้แล้ว!');
            });
        }

        // Fan name input
        if (dom.fanNameInput) {
            dom.fanNameInput.value = state.fanName;
            if (dom.fanNameCounter) dom.fanNameCounter.textContent = `${state.fanName.length}/26`;
            dom.fanNameInput.addEventListener('input', () => {
                state.fanName = dom.fanNameInput.value.slice(0, 26);
                if (dom.fanNameCounter) dom.fanNameCounter.textContent = `${state.fanName.length}/26`;
                saveState();
                scheduleCardRender();
            });
        }

        // Format switcher (studio + dialog)
        dom.formatBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextFormat = btn.dataset.format;
                if (nextFormat !== 'feed' && nextFormat !== 'story') return;
                state.format = nextFormat;
                saveState();
                syncSummaryAndCard();
            });
        });

        // Calendar visibility toggle (studio + dialog)
        dom.showCalendarInputs.forEach((input) => {
            input.addEventListener('change', () => {
                state.showCalendar = input.checked;
                saveState();
                syncSummaryAndCard();
            });
        });

        // Preview dialog
        if (dom.expandPreviewBtn) dom.expandPreviewBtn.addEventListener('click', openPreviewDialog);
        if (dom.canvas) dom.canvas.addEventListener('click', openPreviewDialog);
        if (dom.mobilePreviewBtn) dom.mobilePreviewBtn.addEventListener('click', openPreviewDialog);
        if (dom.dialogCloseBtn && dom.previewDialog) {
            dom.dialogCloseBtn.addEventListener('click', () => dom.previewDialog.close());
        }

        // Export buttons
        if (dom.downloadBtn) dom.downloadBtn.addEventListener('click', handleDownload);
        if (dom.mobileDownloadBtn) dom.mobileDownloadBtn.addEventListener('click', handleDownload);
        if (dom.dialogDownloadBtn) dom.dialogDownloadBtn.addEventListener('click', handleDownload);
        if (dom.shareBtn) dom.shareBtn.addEventListener('click', handleShare);
        if (dom.dialogShareBtn) dom.dialogShareBtn.addEventListener('click', handleShare);
        if (dom.copyBtn) dom.copyBtn.addEventListener('click', handleCopyImage);

        // Clean button availability hint for Copy on browsers without ClipboardItem
        if (dom.copyBtn && (!navigator.clipboard || typeof ClipboardItem === 'undefined')) {
            dom.copyBtn.setAttribute('aria-disabled', 'true');
            dom.copyBtn.title = 'เบราว์เซอร์นี้ไม่รองรับการคัดลอกรูปภาพ';
        }
    }

    /* ============ BOOT ============ */
    function init() {
        loadState();
        initToolbarFocusFallback();
        initDialogLightDismissFallback();
        initListeners();
        syncAll();
        preloadAssets();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
