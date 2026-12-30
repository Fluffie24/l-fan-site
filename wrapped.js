/**
 * L Wrapped 2026 — Interactive Checklist & HD Social Card Exporter
 * Pure client-side HTML5 Canvas renderer (Summary & Detailed Checklist cards).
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

    const MONTH_FULL_EN = {
        1: 'JANUARY',
        2: 'FEBRUARY',
        3: 'MARCH',
        4: 'APRIL',
        5: 'MAY',
        6: 'JUNE',
        7: 'JULY',
        8: 'AUGUST',
        9: 'SEPTEMBER',
        10: 'OCTOBER',
        11: 'NOVEMBER',
        12: 'DECEMBER',
    };

    const CANVAS_DIMS = {
        summary: {
            feed: { width: 1080, height: 1350, fileSuffix: 'Feed' },
            story: { width: 1080, height: 1920, fileSuffix: 'Story' },
        },
        checklist: {
            feed: { width: 1440, height: 1800, fileSuffix: 'Checklist-Feed' },
            story: { width: 1260, height: 2240, fileSuffix: 'Checklist-Story' },
        },
    };

    function getCanvasDims(template = state.template, format = state.format) {
        const t = CANVAS_DIMS[template] || CANVAS_DIMS.summary;
        return t[format] || t.feed;
    }

    function isEventCheckable(ev) {
        return Boolean(ev) && ev.checkable !== false;
    }

    const CHECKABLE_EVENTS = EVENTS.filter(isEventCheckable);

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
        template: 'summary',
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
        templateBtns: Array.from(document.querySelectorAll('[data-template]')),
        formatBtns: Array.from(document.querySelectorAll('[data-format]')),
        summaryOnlyEls: Array.from(document.querySelectorAll('[data-summary-only]')),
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

    /* ============ EVENT DAY & SLICE HELPERS ============ */
    function getEventDays(ev) {
        if (Array.isArray(ev.days) && ev.days.length > 0) {
            return ev.days;
        }
        return [{ id: ev.date, label: ev.dateLabel, month: ev.month }];
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function getDayNumber(dayId) {
        const match = /^\d{4}-\d{2}-(\d{2})$/.exec(dayId || '');
        return match ? Number(match[1]) : 0;
    }

    function formatShortDayRange(days) {
        if (!days || days.length === 0) return '';
        const nums = days.map((d) => getDayNumber(d.id)).filter((n) => n > 0);
        if (nums.length === 0) return '';
        if (nums.length === 1) return pad2(nums[0]);
        return `${pad2(nums[0])}–${pad2(nums[nums.length - 1])}`;
    }

    function formatThaiSliceDate(days, monthNum) {
        const mInfo = MONTH_MAP.get(monthNum);
        const shortTh = mInfo ? mInfo.shortTh : '';
        const nums = days.map((d) => getDayNumber(d.id)).filter((n) => n > 0);
        if (nums.length === 0) return shortTh;
        if (nums.length === 1) return `${nums[0]} ${shortTh}`;
        return `${nums[0]}–${nums[nums.length - 1]} ${shortTh}`;
    }

    function buildEventSlices(events) {
        const slices = [];
        events.forEach((ev, orderIndex) => {
            const evDays = [...getEventDays(ev)].sort((a, b) => a.id.localeCompare(b.id));
            const byMonth = new Map();
            evDays.forEach((d) => {
                if (!byMonth.has(d.month)) byMonth.set(d.month, []);
                byMonth.get(d.month).push(d);
            });
            const isCrossMonth = byMonth.size > 1;
            byMonth.forEach((monthDays, monthNum) => {
                const sortedDays = [...monthDays].sort((a, b) => a.id.localeCompare(b.id));
                slices.push({
                    sliceKey: `${ev.id}::m${monthNum}`,
                    event: ev,
                    month: monthNum,
                    days: sortedDays,
                    dateLabel: isCrossMonth ? formatThaiSliceDate(sortedDays, monthNum) : ev.dateLabel,
                    dayRangeShort: formatShortDayRange(sortedDays),
                    isCrossMonth,
                    sortKey: sortedDays[0] ? sortedDays[0].id : ev.date,
                    orderIndex,
                });
            });
        });

        slices.sort((a, b) => {
            if (a.month !== b.month) return a.month - b.month;
            const dateCmp = a.sortKey.localeCompare(b.sortKey);
            if (dateCmp !== 0) return dateCmp;
            return a.orderIndex - b.orderIndex;
        });
        return slices;
    }

    const EVENT_SLICES = buildEventSlices(EVENTS);

    function getSelectedDaySet(eventId) {
        return state.checkedDays.get(eventId) || null;
    }

    function isEventChecked(eventId) {
        const ev = EVENT_MAP.get(eventId);
        if (!isEventCheckable(ev)) return false;
        const set = state.checkedDays.get(eventId);
        return Boolean(set && set.size > 0);
    }

    function getSliceSelectedCount(slice) {
        if (!isEventCheckable(slice.event)) return 0;
        const set = state.checkedDays.get(slice.event.id);
        if (!set || set.size === 0) return 0;
        let count = 0;
        slice.days.forEach((d) => {
            if (set.has(d.id)) count += 1;
        });
        return count;
    }

    function isSliceChecked(slice) {
        return getSliceSelectedCount(slice) > 0;
    }

    function isSliceFullyChecked(slice) {
        return getSliceSelectedCount(slice) >= slice.days.length && slice.days.length > 0;
    }

    function selectSliceDays(slice) {
        if (!isEventCheckable(slice.event)) return;
        let set = state.checkedDays.get(slice.event.id);
        if (!set) {
            set = new Set();
            state.checkedDays.set(slice.event.id, set);
        }
        slice.days.forEach((d) => set.add(d.id));
    }

    function clearSliceDays(slice) {
        const set = state.checkedDays.get(slice.event.id);
        if (!set) return;
        slice.days.forEach((d) => set.delete(d.id));
        if (set.size === 0) {
            state.checkedDays.delete(slice.event.id);
        }
    }

    function selectAllDaysForEvent(ev) {
        if (!isEventCheckable(ev)) return;
        state.checkedDays.set(ev.id, new Set(getEventDays(ev).map((d) => d.id)));
    }

    function toggleSingleDay(ev, dayId, checked) {
        if (!isEventCheckable(ev)) return;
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
                    if (!isEventCheckable(ev) || !Array.isArray(dayIds)) return;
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
                    if (isEventCheckable(ev)) selectAllDaysForEvent(ev);
                });
            }

            if (typeof parsed.fanName === 'string') {
                state.fanName = parsed.fanName.slice(0, 26);
            }
            if (parsed.template === 'summary' || parsed.template === 'checklist') {
                state.template = parsed.template;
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
                template: state.template,
                format: state.format,
                showCalendar: state.showCalendar,
            }));
        } catch {
            // Ignore storage errors
        }
    }

    /* ============ COMPUTED STATS & MULTI-FACTOR RANKING ============ */
    function getAttendedEvents() {
        return CHECKABLE_EVENTS.filter((ev) => isEventChecked(ev.id));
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
        const total = CHECKABLE_EVENTS.length;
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

    function getFilteredSlices() {
        const query = state.search.trim().toLowerCase();
        return EVENT_SLICES.filter((slice) => {
            const ev = slice.event;
            if (state.filter === 'checked') {
                if (!isEventCheckable(ev) || !isSliceChecked(slice)) {
                    return false;
                }
            }
            if (query) {
                const month = MONTH_MAP.get(slice.month);
                const dayLabels = slice.days.map((d) => d.label).join(' ');
                const haystack = [
                    ev.title,
                    ev.shortTitle || '',
                    ev.location,
                    slice.dateLabel,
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

        const filtered = getFilteredSlices();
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

        // Group filtered slices by month
        const groups = new Map();
        filtered.forEach((slice) => {
            if (!groups.has(slice.month)) groups.set(slice.month, []);
            groups.get(slice.month).push(slice);
        });

        const frag = document.createDocumentFragment();
        groups.forEach((monthSlices, monthNum) => {
            const monthInfo = MONTH_MAP.get(monthNum) || { fullTh: `เดือน ${monthNum}`, en: '' };
            const checkableSlices = monthSlices.filter((s) => isEventCheckable(s.event));
            const checkedInMonth = checkableSlices.filter((s) => isSliceChecked(s)).length;
            const allInMonthChecked = checkableSlices.length > 0 && checkedInMonth === checkableSlices.length;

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
                `${checkedInMonth}/${checkableSlices.length}`
            );
            titleWrap.appendChild(countSpan);

            const toggleBtn = createEl(
                'button',
                'month-toggle-btn',
                allInMonthChecked ? 'ยกเลิกเดือนนี้' : 'ติ๊กทั้งเดือน'
            );
            toggleBtn.type = 'button';
            if (checkableSlices.length === 0) {
                toggleBtn.hidden = true;
            }
            toggleBtn.addEventListener('click', () => {
                const nowAllChecked = checkableSlices.length > 0 && checkableSlices.every((s) => isSliceChecked(s));
                if (nowAllChecked) {
                    checkableSlices.forEach((s) => clearSliceDays(s));
                } else {
                    checkableSlices.forEach((s) => selectSliceDays(s));
                }
                state.lastClearedDays = null;
                saveState();
                syncAll();
            });

            header.appendChild(titleWrap);
            header.appendChild(toggleBtn);
            section.appendChild(header);

            const updateMonthHeader = () => {
                const newCheckedInMonth = checkableSlices.filter((s) => isSliceChecked(s)).length;
                countSpan.textContent = `${newCheckedInMonth}/${checkableSlices.length}`;
                countSpan.classList.toggle('has-checked', newCheckedInMonth > 0);
                toggleBtn.textContent = checkableSlices.length > 0 && newCheckedInMonth === checkableSlices.length
                    ? 'ยกเลิกเดือนนี้'
                    : 'ติ๊กทั้งเดือน';
            };

            const list = createEl('div', 'month-list');
            monthSlices.forEach((slice) => {
                const ev = slice.event;
                const checkable = isEventCheckable(ev);
                const sliceDays = slice.days;
                const multiInSlice = sliceDays.length > 1;

                if (!checkable) {
                    const row = createEl('div', 'event-ticket event-ticket-uncheckable');
                    const iconWrap = createEl('span', 'ticket-uncheckable-icon');
                    iconWrap.setAttribute('aria-hidden', 'true');
                    iconWrap.appendChild(createEl('i', 'fas fa-calendar-day'));

                    const datePill = createEl('span', 'ticket-date-pill ticket-date-pill-muted', slice.dateLabel);

                    const body = createEl('span', 'ticket-body');
                    body.appendChild(createEl('span', 'ticket-title', ev.title));

                    const meta = createEl('span', 'ticket-meta');
                    const loc = createEl('span', 'ticket-location');
                    const locIcon = createEl('i', 'fas fa-location-dot');
                    locIcon.setAttribute('aria-hidden', 'true');
                    loc.appendChild(locIcon);
                    loc.appendChild(document.createTextNode(ev.location));
                    meta.appendChild(loc);

                    const infoBadge = createEl('span', 'ticket-info-badge');
                    const infoIcon = createEl('i', 'fas fa-circle-info');
                    infoIcon.setAttribute('aria-hidden', 'true');
                    infoBadge.appendChild(infoIcon);
                    infoBadge.appendChild(document.createTextNode('ไม่มีรอบแฟนคลับ · ไม่เปิดเช็กอิน'));
                    meta.appendChild(infoBadge);
                    body.appendChild(meta);

                    const side = createEl('span', 'ticket-side');

                    row.appendChild(iconWrap);
                    row.appendChild(datePill);
                    row.appendChild(body);
                    row.appendChild(side);
                    list.appendChild(row);
                    return;
                }

                const selCount = getSliceSelectedCount(slice);
                const allSelected = selCount >= sliceDays.length;
                const partialSelected = selCount > 0 && selCount < sliceDays.length;

                const label = createEl('label', `event-ticket${!supportsHasSelector && selCount > 0 ? ' is-checked' : ''}`);

                const input = document.createElement('input');
                input.type = 'checkbox';
                input.className = 'ticket-checkbox';
                input.value = slice.sliceKey;
                input.checked = allSelected;
                input.indeterminate = partialSelected;

                const datePill = createEl('span', 'ticket-date-pill', slice.dateLabel);

                const body = createEl('span', 'ticket-body');
                body.appendChild(createEl('span', 'ticket-title', ev.title));

                const meta = createEl('span', 'ticket-meta');
                const loc = createEl('span', 'ticket-location');
                const locIcon = createEl('i', 'fas fa-location-dot');
                locIcon.setAttribute('aria-hidden', 'true');
                loc.appendChild(locIcon);
                loc.appendChild(document.createTextNode(ev.location));
                meta.appendChild(loc);

                if (slice.isCrossMonth) {
                    const linkBadge = createEl('span', 'ticket-link-badge');
                    const linkIcon = createEl('i', 'fas fa-link');
                    linkIcon.setAttribute('aria-hidden', 'true');
                    linkBadge.appendChild(linkIcon);
                    linkBadge.appendChild(document.createTextNode(`งานต่อเนื่อง · ${ev.dateLabel}`));
                    meta.appendChild(linkBadge);
                }

                body.appendChild(meta);

                const side = createEl('span', 'ticket-side');
                const stamp = createEl('span', 'ticket-stamp');
                const stampIcon = createEl('i', 'fas fa-star');
                stampIcon.setAttribute('aria-hidden', 'true');
                const stampText = document.createTextNode(
                    multiInSlice
                        ? (allSelected ? 'ครบทุกวัน' : `ไป ${selCount}/${sliceDays.length} วัน`)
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

                if (!multiInSlice) {
                    input.addEventListener('change', () => {
                        if (input.checked) {
                            selectSliceDays(slice);
                        } else {
                            clearSliceDays(slice);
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
                    daysBar.setAttribute('aria-label', `เลือกวันที่ไป ${ev.title} (${slice.dateLabel})`);
                    daysBar.appendChild(createEl('span', 'ticket-days-label', 'วันที่ไป:'));

                    const dayInputs = [];
                    const allBtn = createEl('button', 'day-all-btn', 'ทุกวัน');
                    allBtn.type = 'button';
                    allBtn.setAttribute('aria-pressed', String(allSelected));

                    const syncMultiCardUI = () => {
                        const curCount = getSliceSelectedCount(slice);
                        const isAll = curCount >= sliceDays.length;
                        const isPartial = curCount > 0 && curCount < sliceDays.length;
                        const curSet = getSelectedDaySet(ev.id);

                        input.checked = isAll;
                        input.indeterminate = isPartial;
                        stampText.textContent = isAll ? 'ครบทุกวัน' : (isPartial ? `ไป ${curCount}/${sliceDays.length} วัน` : 'ครบทุกวัน');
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

                    const selectedSet = getSelectedDaySet(ev.id);
                    sliceDays.forEach((day) => {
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
                        if (isSliceFullyChecked(slice)) {
                            clearSliceDays(slice);
                        } else {
                            selectSliceDays(slice);
                        }
                        syncMultiCardUI();
                    });

                    input.addEventListener('change', () => {
                        if (isSliceFullyChecked(slice)) {
                            clearSliceDays(slice);
                        } else {
                            selectSliceDays(slice);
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

        dom.templateBtns.forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.dataset.template === state.template));
        });

        dom.summaryOnlyEls.forEach((el) => {
            el.hidden = state.template !== 'summary';
        });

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

        if (dom.canvas) {
            dom.canvas.setAttribute(
                'aria-label',
                state.template === 'checklist'
                    ? 'ตัวอย่างการ์ดเช็กลิสต์ทั้งปี L Wrapped 2026'
                    : 'ตัวอย่างการ์ดสรุป L Wrapped 2026'
            );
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
                document.fonts.load(`700 24px "Outfit"`),
                document.fonts.load(`700 24px "Mitr"`),
                document.fonts.load(`600 32px "Mitr"`),
                document.fonts.load(`700 24px "Prompt"`),
                document.fonts.load(`600 18px "Prompt"`),
                document.fonts.load(`500 20px "Prompt"`),
                document.fonts.load(`400 16px "Prompt"`),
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
        const raw = wordSegmenter
            ? Array.from(wordSegmenter.segment(text), (part) => part.segment)
            : text.split(/(\s+)/).filter(Boolean);
        // Keep opening brackets glued to the next token and closing brackets to the previous token
        const merged = [];
        for (let i = 0; i < raw.length; i += 1) {
            const tok = raw[i];
            if (/^[(\[「]+$/.test(tok) && i + 1 < raw.length && !/^\s+$/.test(raw[i + 1])) {
                raw[i + 1] = tok + raw[i + 1];
            } else if (/^[)\]」]+$/.test(tok) && merged.length > 0 && !/^\s+$/.test(merged[merged.length - 1])) {
                merged[merged.length - 1] += tok;
            } else {
                merged.push(tok);
            }
        }
        return merged;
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

    function drawHeartPath(ctx, cx, cy, size) {
        const s = size / 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy + s * 0.78);
        ctx.bezierCurveTo(cx - s * 1.18, cy + s * 0.14, cx - s * 1.18, cy - s * 0.92, cx, cy - s * 0.24);
        ctx.bezierCurveTo(cx + s * 1.18, cy - s * 0.92, cx + s * 1.18, cy + s * 0.14, cx, cy + s * 0.78);
        ctx.closePath();
    }

    function drawHeart(ctx, cx, cy, size, color, alpha = 1) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        drawHeartPath(ctx, cx, cy, size);
        ctx.fill();
        ctx.restore();
    }

    function drawGlossyHeart(ctx, cx, cy, size, fillColor, strokeColor = null) {
        ctx.save();
        drawHeartPath(ctx, cx, cy, size);
        ctx.fillStyle = fillColor;
        ctx.fill();
        if (strokeColor) {
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }
        // Tiny sticker highlight dot on upper-left lobe
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.beginPath();
        ctx.ellipse(
            cx - size * 0.2,
            cy - size * 0.18,
            Math.max(1.4, size * 0.1),
            Math.max(1.1, size * 0.065),
            -0.55,
            0,
            Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
    }

    function drawHeartOutline(ctx, cx, cy, size, strokeColor, lineWidth = 2.1, fillColor = '#FFFFFF') {
        ctx.save();
        drawHeartPath(ctx, cx, cy, size);
        if (fillColor) {
            ctx.fillStyle = fillColor;
            ctx.fill();
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
    }

    function drawMiniCornerDoodle(ctx, x, y, w, h, monthNum, tone) {
        const rightX = x + w - 18;
        const botY = y + h - 18;
        const variant = (monthNum - 1) % 3;
        ctx.save();
        if (variant === 0) {
            // Tiny fluffy cloud + gliding Wataridori birds
            ctx.globalAlpha = 0.26;
            ctx.fillStyle = tone.accent;
            ctx.beginPath();
            ctx.arc(rightX - 38, botY - 8, 11, Math.PI * 0.5, Math.PI * 1.5);
            ctx.arc(rightX - 24, botY - 14, 14, Math.PI * 1.05, Math.PI * 1.95);
            ctx.arc(rightX - 11, botY - 7, 10, Math.PI * 1.5, Math.PI * 0.5);
            ctx.closePath();
            ctx.fill();
            drawBird(ctx, rightX - 66, botY - 30, 18, tone.text, 1.8, 0.24);
            drawBird(ctx, rightX - 44, botY - 36, 13, tone.accent, 1.6, 0.22);
        } else if (variant === 1) {
            // Twin sparkles + tiny pastel heart
            drawSparkle(ctx, rightX - 20, botY - 18, 14, tone.accent, 0.26);
            drawSparkle(ctx, rightX - 44, botY - 10, 8.5, '#F59E0B', 0.28);
            drawHeart(ctx, rightX - 42, botY - 30, 13, '#F472B6', 0.24);
        } else {
            // Duo pastel hearts + sparkle
            drawHeart(ctx, rightX - 18, botY - 14, 18, tone.accent, 0.24);
            drawHeart(ctx, rightX - 38, botY - 24, 12, '#8B5CF6', 0.2);
            drawSparkle(ctx, rightX - 50, botY - 12, 9, tone.text, 0.22);
        }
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

    function renderWrappedCard(canvas, format = state.format, template = state.template) {
        if (template === 'checklist') {
            renderChecklistCard(canvas, format);
        } else {
            renderSummaryCard(canvas, format);
        }
    }

    function drawCheckIcon(ctx, cx, cy, size, color, lineWidth = 2.6) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const r = size / 2;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.56, cy + r * 0.04);
        ctx.lineTo(cx - r * 0.14, cy + r * 0.46);
        ctx.lineTo(cx + r * 0.62, cy - r * 0.42);
        ctx.stroke();
        ctx.restore();
    }

    function drawCircleCheckbox(ctx, cx, cy, r, stateStyle = 'unchecked') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);

        if (stateStyle === 'full') {
            ctx.fillStyle = '#FCE7F3';
            ctx.fill();
            ctx.strokeStyle = '#EC4899';
            ctx.lineWidth = 2.1;
            ctx.stroke();
        } else if (stateStyle === 'partial') {
            ctx.fillStyle = '#EDE9FE';
            ctx.fill();
            ctx.strokeStyle = '#8B5CF6';
            ctx.lineWidth = 2.1;
            ctx.stroke();
        } else {
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#F472B6';
            ctx.lineWidth = 2.1;
            ctx.stroke();
            ctx.restore();
            return;
        }

        // Oversized checkmark sweeping cleanly past the top-right rim
        const tickWidth = r >= 9 ? 3.4 : 3.1;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.52, cy + r * 0.04);
        ctx.lineTo(cx - r * 0.06, cy + r * 0.52);
        ctx.lineTo(cx + r * 1.28, cy - r * 1.08);

        // Soft cutout halo breaking across the circle rim
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = tickWidth + 2.4;
        ctx.stroke();

        ctx.strokeStyle = stateStyle === 'partial' ? '#7C3AED' : '#C81E6E';
        ctx.lineWidth = tickWidth;
        ctx.stroke();
        ctx.restore();
    }

    function drawChecklistCard(ctx, { x, y, w, h, stats, slices, monthNum, tone, fontSize, lineH, headerH, headerInset, rowPadY, rowPadX, checkColW, checkGap, dateColW, dateGap, isStory, monthLayouts }) {
        // Soft elevated pastel card shell
        ctx.save();
        ctx.shadowColor = 'rgba(14, 116, 198, 0.08)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 5;
        fillRoundRect(ctx, x, y, w, h, 24, tone.cardBg);
        ctx.restore();
        strokeRoundRect(ctx, x, y, w, h, 24, tone.border, 2.2);

        // Cute floating inset pill ribbon header
        const hx = x + headerInset;
        const hy = y + headerInset;
        const hw = w - headerInset * 2;
        const hGrad = ctx.createLinearGradient(hx, hy, hx + hw, hy);
        hGrad.addColorStop(0, tone.headerStart);
        hGrad.addColorStop(1, tone.headerEnd);
        fillRoundRect(ctx, hx, hy, hw, headerH, 16, hGrad);
        strokeRoundRect(ctx, hx, hy, hw, headerH, 16, 'rgba(255, 255, 255, 0.85)', 1.5);

        // Header contents: sparkle + English month + white Thai pill + optional heart count pill
        const mInfo = MONTH_MAP.get(monthNum) || { shortTh: `${monthNum}` };
        const enName = MONTH_FULL_EN[monthNum] || (mInfo.en || '').toUpperCase();
        const headCY = hy + headerH / 2 + 0.5;

        drawSparkle(ctx, hx + 18, headCY, isStory ? 9.5 : 8.5, tone.accent, 0.9);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${isStory ? 23 : 20.5}px ${FONT_DISPLAY}`;
        ctx.fillStyle = tone.text;
        ctx.fillText(enName, hx + 33, headCY + 0.5);
        const enW = ctx.measureText(enName).width;

        // Cute white Thai month mini-pill
        const thText = mInfo.shortTh;
        const thSize = isStory ? 16 : 14.5;
        ctx.font = `600 ${thSize}px ${FONT_THAI_HEAD}`;
        const thW = ctx.measureText(thText).width + 16;
        const thH = isStory ? 26 : 24;
        const thX = hx + 42 + enW;
        const thY = headCY - thH / 2;
        fillRoundRect(ctx, thX, thY, thW, thH, thH / 2, 'rgba(255, 255, 255, 0.92)');
        ctx.textAlign = 'center';
        ctx.fillStyle = tone.subText;
        ctx.fillText(thText, thX + thW / 2, headCY + 0.5);

        const checkableSlices = slices.filter((s) => isEventCheckable(s.event));
        const checkedInMonth = checkableSlices.filter((s) => isSliceChecked(s)).length;
        if (checkedInMonth > 0) {
            const pillText = `${checkedInMonth}/${checkableSlices.length}`;
            const pillFontSize = isStory ? 16 : 14.5;
            ctx.font = `700 ${pillFontSize}px ${FONT_DISPLAY}`;
            const textW = ctx.measureText(pillText).width;
            const heartSize = isStory ? 12 : 11;
            const pw = textW + heartSize + 24;
            const ph = isStory ? 28 : 26;
            const px = hx + hw - 8 - pw;
            const py = headCY - ph / 2;
            fillRoundRect(ctx, px, py, pw, ph, ph / 2, tone.accent);
            drawHeart(ctx, px + 13, headCY + 0.5, heartSize, '#FFFFFF', 0.95);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(pillText, px + 22, headCY + 1);
        }

        // Event rows
        let curY = hy + headerH + 6;
        const innerPadX = rowPadX;
        const checkCX = x + innerPadX + checkColW / 2;
        const dateX = x + innerPadX + checkColW + checkGap;
        const titleX = dateX + dateColW + dateGap;
        const titleFontBase = fontSize;

        monthLayouts.forEach((item, idx) => {
            const { slice, lines, rowH } = item;
            const ev = slice.event;
            const checkable = isEventCheckable(ev);
            const selCount = checkable ? getSliceSelectedCount(slice) : 0;
            const isFull = checkable && selCount >= slice.days.length;
            const isPartial = checkable && selCount > 0 && !isFull;

            if (isFull) {
                fillRoundRect(ctx, x + 7, curY + 1.5, w - 14, rowH - 3, 12, 'rgba(252, 231, 243, 0.74)');
            } else if (isPartial) {
                fillRoundRect(ctx, x + 7, curY + 1.5, w - 14, rowH - 3, 12, 'rgba(237, 233, 254, 0.70)');
            }

            if (idx > 0 && !isFull && !isPartial) {
                ctx.save();
                ctx.setLineDash([2.5, 4.5]);
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(x + innerPadX + 2, curY);
                ctx.lineTo(x + w - innerPadX - 2, curY);
                ctx.stroke();
                ctx.restore();
            }

            const firstLineCY = curY + rowPadY + lineH * 0.52;

            // Column 1: Circle checkbox with oversized overflowing tick (or muted sparkle for uncheckable)
            const boxR = isStory ? 9.2 : 8.4;
            if (!checkable) {
                drawSparkle(ctx, checkCX, firstLineCY, isStory ? 9.5 : 8.5, '#94A3B8', 0.9);
            } else if (isFull) {
                drawCircleCheckbox(ctx, checkCX, firstLineCY, boxR, 'full');
            } else if (isPartial) {
                drawCircleCheckbox(ctx, checkCX, firstLineCY, boxR, 'partial');
            } else {
                drawCircleCheckbox(ctx, checkCX, firstLineCY, boxR, 'unchecked');
            }

            // Column 2: Cute soft rounded date tag
            const dateTagH = Math.round(titleFontBase + 6);
            const dateTagY = firstLineCY - dateTagH / 2 + 0.5;
            const dateBg = !checkable
                ? 'rgba(226, 232, 240, 0.7)'
                : (isFull ? 'rgba(255, 255, 255, 0.88)' : (isPartial ? 'rgba(255, 255, 255, 0.88)' : tone.dateBg));
            fillRoundRect(ctx, dateX - 2, dateTagY, dateColW + 2, dateTagH, 8, dateBg);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const isRange = slice.dayRangeShort.length > 3;
            const dateFontSize = isRange ? Math.max(13, titleFontBase - 2) : Math.max(14, titleFontBase - 0.5);
            ctx.font = `700 ${dateFontSize}px ${FONT_DISPLAY}`;
            ctx.fillStyle = !checkable
                ? '#64748B'
                : (isFull ? '#BE185D' : (isPartial ? '#6D28D9' : tone.text));
            ctx.fillText(slice.dayRangeShort, dateX - 1 + dateColW / 2, firstLineCY + 1);

            // Column 3: Larger Event Short Title
            const weight = !checkable
                ? 400
                : ((isFull || isPartial) ? 600 : (stats.count === 0 ? 500 : 400));
            ctx.font = `${weight} ${titleFontBase}px ${FONT_BODY}`;
            ctx.fillStyle = !checkable
                ? '#64748B'
                : ((isFull || isPartial) ? '#0F172A' : (stats.count === 0 ? '#1E293B' : '#334155'));
            ctx.textAlign = 'left';

            lines.forEach((line, li) => {
                const ly = curY + rowPadY + li * lineH + lineH * 0.52;
                ctx.fillText(line, titleX, ly);
            });

            curY += rowH;
        });

        // Cozy low-opacity corner doodle when there is plenty of empty room
        const remainingH = (y + h) - curY;
        if (remainingH >= 75) {
            drawMiniCornerDoodle(ctx, x, y, w, h, monthNum, tone);
        }
    }

    function renderChecklistCard(canvas, format = state.format) {
        if (!canvas) return;
        const dims = getCanvasDims('checklist', format);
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

        // 1. Dreamy pastel cotton-candy sky backdrop
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#CFEFFF');
        bgGrad.addColorStop(0.34, '#E8ECFF');
        bgGrad.addColorStop(0.68, '#FFE5F3');
        bgGrad.addColorStop(1, '#D8F1FF');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        const washTop = ctx.createRadialGradient(170, 110, 20, 170, 110, 620);
        washTop.addColorStop(0, 'rgba(56, 189, 248, 0.30)');
        washTop.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = washTop;
        ctx.fillRect(0, 0, W, H);

        const washBot = ctx.createRadialGradient(W - 140, H - 150, 20, W - 140, H - 150, 640);
        washBot.addColorStop(0, 'rgba(244, 114, 182, 0.28)');
        washBot.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = washBot;
        ctx.fillRect(0, 0, W, H);

        // Soft pastel polka-dot grid
        ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
        for (let dy = 20; dy < H; dy += 34) {
            for (let dx = 20; dx < W; dx += 34) {
                ctx.beginPath();
                ctx.arc(dx, dy, 2.3, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Cute clouds, Wataridori birds & margin sparkles/hearts
        drawCloud(ctx, 115, isStory ? 56 : 24, isStory ? 0.95 : 0.78, 0.72);
        drawCloud(ctx, W - 185, isStory ? H - 52 : H - 24, 1.0, 0.68);
        drawBird(ctx, W - 260, isStory ? 52 : 24, 42, '#0284C7', 2.8, 0.32);
        drawBird(ctx, W - 204, isStory ? 36 : 16, 30, '#EC4899', 2.4, 0.28);
        if (isStory) {
            drawSparkle(ctx, 90, H - 48, 15, '#FBBF24', 0.75);
            drawHeart(ctx, 134, H - 42, 22, '#F472B6', 0.58);
            drawSparkle(ctx, W - 82, 46, 13, '#A855F7', 0.62);
        }

        // 2. Keepsake Diary Card with dashed inner stitching & washi tape corners
        const cardX = isStory ? 26 : 28;
        const cardY = isStory ? 76 : 30;
        const cardW = W - cardX * 2;
        const cardH = isStory ? 2088 : 1740;

        ctx.save();
        ctx.shadowColor = 'rgba(14, 116, 198, 0.16)';
        ctx.shadowBlur = 40;
        ctx.shadowOffsetY = 16;
        fillRoundRect(ctx, cardX, cardY, cardW, cardH, 42, '#FFFFFF');
        ctx.restore();

        strokeRoundRect(ctx, cardX, cardY, cardW, cardH, 42, '#93C5FD', 3.5);

        // Cute pastel dashed inner stitching
        ctx.save();
        ctx.setLineDash([10, 8]);
        strokeRoundRect(ctx, cardX + 12, cardY + 12, cardW - 24, cardH - 24, 32, '#F9A8D4', 2);
        ctx.restore();

        // Corner washi-tape strips (kept safely above header content)
        drawWashiTape(ctx, cardX + 76, cardY + 4, 116, 26, -14, '#7DD3FC');
        drawWashiTape(ctx, cardX + cardW - 76, cardY + 4, 116, 26, 14, '#F9A8D4');

        // 3. Cute Editorial Header Band (no kicker above heading)
        const padX = cardX + 24;
        const innerW = cardW - 48;
        const headerTop = cardY + (isStory ? 28 : 26);
        const headerH = isStory ? 152 : 148;
        const headerCY = headerTop + headerH / 2;

        // Soft decorative corner sparkle near avatar
        drawHeart(ctx, padX + 10, headerTop + 18, 16, '#F472B6', 0.55);
        drawSparkle(ctx, padX + 148, headerTop + 20, 12, '#FBBF24', 0.85);

        // Left: L portrait + tilted cat-bunny mascot sticker
        const avatarR = isStory ? 62 : 60;
        const avatarCX = padX + avatarR + 14;
        const avatarCY = headerCY;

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
        ctx.arc(avatarCX, avatarCY, avatarR + 7.5, 0, Math.PI * 2);
        ctx.fillStyle = ringGrad;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR + 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCX, avatarCY, avatarR - 1.5, 0, Math.PI * 2);
        ctx.clip();
        if (assets.profile) {
            const iw = assets.profile.naturalWidth || assets.profile.width;
            const ih = assets.profile.naturalHeight || assets.profile.height;
            ctx.drawImage(
                assets.profile,
                iw * 0.12,
                ih * 0.02,
                iw * 0.82,
                ih * 0.82,
                avatarCX - avatarR,
                avatarCY - avatarR,
                avatarR * 2,
                avatarR * 2
            );
        } else {
            ctx.fillStyle = '#E0F2FE';
            ctx.fillRect(avatarCX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2);
            ctx.fillStyle = '#0369A1';
            ctx.font = `800 44px ${FONT_DISPLAY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('L', avatarCX, avatarCY + 2);
        }
        ctx.restore();

        // Overlapping cat-bunny mascot sticker
        const stSize = 56;
        const stCX = avatarCX + avatarR * 0.72;
        const stCY = avatarCY + avatarR * 0.64;
        ctx.save();
        ctx.translate(stCX, stCY);
        ctx.rotate((10 * Math.PI) / 180);
        ctx.shadowColor = 'rgba(200, 30, 110, 0.24)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.beginPath();
        ctx.arc(0, 0, stSize / 2 + 4, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(stCX, stCY);
        ctx.rotate((10 * Math.PI) / 180);
        ctx.beginPath();
        ctx.arc(0, 0, stSize / 2 + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#F9A8D4';
        ctx.lineWidth = 2.6;
        ctx.stroke();
        if (assets.mascot) {
            ctx.drawImage(assets.mascot, -stSize * 0.44, -stSize * 0.44, stSize * 0.88, stSize * 0.88);
        } else {
            drawHeart(ctx, 0, 0, 24, '#C81E6E', 1);
        }
        ctx.restore();

        // Right: Cute Ticket / Stamp Stat Box
        const statW = isStory ? 344 : 396;
        const statH = isStory ? 128 : 124;
        const statX = padX + innerW - statW;
        const statY = headerCY - statH / 2;

        const statGrad = ctx.createLinearGradient(statX, statY, statX + statW, statY + statH);
        statGrad.addColorStop(0, '#EFF8FF');
        statGrad.addColorStop(1, '#FFF0F7');
        ctx.save();
        ctx.shadowColor = 'rgba(14, 116, 198, 0.1)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 5;
        fillRoundRect(ctx, statX, statY, statW, statH, 26, statGrad);
        ctx.restore();
        strokeRoundRect(ctx, statX, statY, statW, statH, 26, '#93C5FD', 2.4);

        // Cute inner dashed ticket frame
        ctx.save();
        ctx.setLineDash([6, 5]);
        strokeRoundRect(ctx, statX + 7, statY + 7, statW - 14, statH - 14, 20, 'rgba(244, 114, 182, 0.45)', 1.5);
        ctx.restore();

        // Count line inside stat box
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const bigNumStr = String(stats.count);
        ctx.font = `800 ${isStory ? 44 : 46}px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#16243D';
        ctx.fillText(bigNumStr, statX + 22, statY + (isStory ? 50 : 48));
        const bigNumW = ctx.measureText(bigNumStr).width;

        ctx.font = `600 ${isStory ? 21 : 22}px ${FONT_THAI_HEAD}`;
        ctx.fillStyle = '#0369A1';
        ctx.fillText(`/ ${stats.total} งาน`, statX + 28 + bigNumW, statY + (isStory ? 47 : 45));

        ctx.textAlign = 'right';
        ctx.font = `800 ${isStory ? 25 : 26}px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#C81E6E';
        ctx.fillText(`${stats.pct}%`, statX + statW - 22, statY + (isStory ? 47 : 45));

        // Progress bar with mini heart tip when pct > 0
        const pBarX = statX + 22;
        const pBarY = statY + (isStory ? 62 : 60);
        const pBarW = statW - 44;
        const pBarH = 12;
        fillRoundRect(ctx, pBarX, pBarY, pBarW, pBarH, 6, '#DBEAFE');
        if (stats.pct > 0) {
            const fillW = Math.max(pBarH, (pBarW * Math.min(100, stats.pct)) / 100);
            const progGrad = ctx.createLinearGradient(pBarX, pBarY, pBarX + pBarW, pBarY);
            progGrad.addColorStop(0, '#0EA5E9');
            progGrad.addColorStop(0.55, '#8B5CF6');
            progGrad.addColorStop(1, '#EC4899');
            fillRoundRect(ctx, pBarX, pBarY, fillW, pBarH, 6, progGrad);
            drawGlossyHeart(ctx, pBarX + fillW, pBarY + pBarH / 2, 16, '#EC4899', '#FFFFFF');
        }

        // Compact Rank Pill inside stat box
        drawRankTagPill(ctx, {
            rank: stats.rank,
            x: statX + statW / 2,
            y: statY + (isStory ? 83 : 81),
            h: 32,
            isStory: false,
            align: 'center',
            maxWidth: statW - 34,
        });

        // Center-Left: Bubbly Headline + Dual-Color Penlights + Fan Ribbon + Thai Subtitle
        const textStartX = avatarCX + avatarR + 30;
        const textMaxW = statX - textStartX - 20;

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const titleSize = fitFontSize(ctx, 'L Wrapped 2026', {
            maxWidth: textMaxW - 54,
            maxSize: isStory ? 62 : 68,
            minSize: 44,
            weight: 800,
            family: FONT_DISPLAY,
        });
        ctx.font = `800 ${titleSize}px ${FONT_DISPLAY}`;
        const h1 = 'L Wrapped ';
        const h2 = '2026';
        const h1W = ctx.measureText(h1).width;
        const h2W = ctx.measureText(h2).width;
        const titleBaselineY = headerCY - 7;

        ctx.save();
        ctx.shadowColor = 'rgba(236, 72, 153, 0.16)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = '#16243D';
        ctx.fillText(h1, textStartX, titleBaselineY);
        ctx.fillStyle = '#C81E6E';
        ctx.fillText(h2, textStartX + h1W, titleBaselineY);
        ctx.restore();

        // Dual-color With L mini penlight sticks (Sky + Lavender) + sparkle
        const stickX = textStartX + h1W + h2W + 18;
        const stickY = titleBaselineY - titleSize * 0.54;
        ctx.save();
        ctx.translate(stickX, stickY + 14);
        ctx.rotate(-0.22);
        fillRoundRect(ctx, -4, -18, 8, 28, 4, '#38BDF8');
        fillRoundRect(ctx, -3, 10, 6, 8, 2, '#94A3B8');
        ctx.restore();

        ctx.save();
        ctx.translate(stickX + 16, stickY + 18);
        ctx.rotate(0.2);
        fillRoundRect(ctx, -4, -18, 8, 28, 4, '#A855F7');
        fillRoundRect(ctx, -3, 10, 6, 8, 2, '#94A3B8');
        ctx.restore();
        drawSparkle(ctx, stickX + 34, stickY + 4, 11, '#FBBF24', 0.92);

        // Below heading: Fan Name Pill + sweet Thai subtitle
        const fanText = fanName || 'ผู้ประสบภัยพิบัติ · L’s Fan';
        const fanPillH = 40;
        const fanPillY = headerCY + 14;
        const fanSize = fitFontSize(ctx, fanText, {
            maxWidth: Math.min(textMaxW - 58, 360),
            maxSize: 21,
            minSize: 16,
            weight: 600,
            family: FONT_THAI_HEAD,
        });
        ctx.font = `600 ${fanSize}px ${FONT_THAI_HEAD}`;
        const clippedFan = wrapTextLines(ctx, fanText, Math.min(textMaxW - 58, 360), 1)[0] || fanText;
        const fanPillW = Math.min(textMaxW, Math.max(170, ctx.measureText(clippedFan).width + 60));

        fillRoundRect(ctx, textStartX, fanPillY, fanPillW, fanPillH, fanPillH / 2, '#FCE7F3');
        strokeRoundRect(ctx, textStartX, fanPillY, fanPillW, fanPillH, fanPillH / 2, '#F9A8D4', 2);
        drawGlossyHeart(ctx, textStartX + 23, fanPillY + fanPillH / 2 + 0.5, 17, '#EC4899');
        ctx.fillStyle = '#9D174D';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(clippedFan, textStartX + 40, fanPillY + fanPillH / 2 + 1);

        const subGap = 14;
        const subX = textStartX + fanPillW + subGap;
        const subAvailW = textStartX + textMaxW - subX;
        if (subAvailW > 135) {
            ctx.font = `500 ${isStory ? 18 : 19}px ${FONT_THAI_HEAD}`;
            ctx.fillStyle = '#64748B';
            ctx.fillText('ความทรงจำปี 2026', subX, fanPillY + fanPillH / 2 + 1);
        }

        // Soft pastel dashed divider below header
        const headerDivY = headerTop + headerH + 4;
        ctx.save();
        ctx.setLineDash([7, 7]);
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(padX + 6, headerDivY);
        ctx.lineTo(padX + innerW - 6, headerDivY);
        ctx.stroke();
        ctx.restore();

        // 4. Two-Pass Dynamic Variable-Height 12-Month Grid (Zero Truncation Auto-Fit!)
        const gridTop = headerDivY + 14;
        const footerH = isStory ? 58 : 56;
        const gridBottom = cardY + cardH - footerH - 14;
        const availGridH = gridBottom - gridTop;

        const cols = isStory ? 2 : 3;
        const rows = isStory ? 6 : 4;
        const colGap = isStory ? 16 : 15;
        const rowGap = 14;
        const colW = (innerW - colGap * (cols - 1)) / cols;

        const rowPadX = 12;
        const checkColW = isStory ? 26 : 24;
        const checkGap = 7;
        const dateColW = isStory ? 64 : 58;
        const dateGap = 8;
        const titleMaxW = colW - rowPadX * 2 - checkColW - checkGap - dateColW - dateGap;
        const headerInset = 8;
        const monthHeaderH = isStory ? 46 : 42;

        // Group slices by month 1..12
        const slicesByMonth = new Map();
        for (let m = 1; m <= 12; m += 1) slicesByMonth.set(m, []);
        EVENT_SLICES.forEach((slice) => {
            if (slicesByMonth.has(slice.month)) {
                slicesByMonth.get(slice.month).push(slice);
            }
        });

        // Pass 1: Choose largest readable fontSize guaranteed to fit with zero truncation
        let fontSize = isStory ? 24.5 : 21;
        const minFontSize = isStory ? 16 : 14;
        let chosenLayout = null;

        while (fontSize >= minFontSize - 0.01) {
            const lineH = Math.round(fontSize * 1.22);
            const rowPadY = fontSize >= 18 ? 6 : 5;
            const monthLayoutsByNum = new Map();
            const rowMinH = Array(rows).fill(0);
            let hadTruncation = false;

            for (let m = 1; m <= 12; m += 1) {
                const r = Math.floor((m - 1) / cols);
                const mSlices = slicesByMonth.get(m) || [];
                let totalEventsH = 0;
                const items = mSlices.map((slice) => {
                    const label = slice.event.shortTitle || slice.event.title;
                    ctx.font = `600 ${fontSize}px ${FONT_BODY}`;
                    const lines = wrapTextLines(ctx, label, titleMaxW, 2);
                    if (lines.length > 0 && lines[lines.length - 1].endsWith('…') && !label.endsWith('…')) {
                        hadTruncation = true;
                    }
                    const rh = lines.length * lineH + rowPadY * 2;
                    totalEventsH += rh;
                    return { slice, lines, rowH: rh };
                });
                const cardMinH = headerInset + monthHeaderH + 6 + totalEventsH + 10;
                monthLayoutsByNum.set(m, { items, cardMinH });
                if (cardMinH > rowMinH[r]) rowMinH[r] = cardMinH;
            }

            const totalMinH = rowMinH.reduce((sum, v) => sum + v, 0) + rowGap * (rows - 1);
            if ((totalMinH <= availGridH && !hadTruncation) || fontSize <= minFontSize + 0.01) {
                chosenLayout = {
                    fontSize,
                    lineH,
                    rowPadY,
                    monthLayoutsByNum,
                    rowMinH,
                    totalMinH,
                };
                break;
            }
            fontSize = Math.round((fontSize - 0.5) * 10) / 10;
        }

        // Pass 2: Distribute remaining vertical slack cleanly across rows
        const slack = Math.max(0, availGridH - chosenLayout.totalMinH);
        const sumMinH = chosenLayout.rowMinH.reduce((sum, v) => sum + v, 0) || 1;
        const rowHeights = chosenLayout.rowMinH.map((minH) => {
            const shareEven = slack / rows;
            const shareProp = (slack * minH) / sumMinH;
            return minH + shareEven * 0.5 + shareProp * 0.5;
        });

        const monthTones = [
            {
                cardBg: '#F8FDFF',
                border: '#93C5FD',
                headerStart: '#C7EBFF',
                headerEnd: '#E0F5FF',
                text: '#0369A1',
                subText: '#0284C7',
                dateBg: '#E0F2FE',
                accent: '#0EA5E9',
            },
            {
                cardBg: '#FAF8FF',
                border: '#C4B5FD',
                headerStart: '#E4DBFF',
                headerEnd: '#F0EBFF',
                text: '#5B21B6',
                subText: '#6D28D9',
                dateBg: '#EDE9FE',
                accent: '#8B5CF6',
            },
            {
                cardBg: '#FFF9FC',
                border: '#F9A8D4',
                headerStart: '#FFD6EC',
                headerEnd: '#FFEAF4',
                text: '#9D174D',
                subText: '#BE185D',
                dateBg: '#FCE7F3',
                accent: '#EC4899',
            },
        ];

        let rowY = gridTop;
        for (let r = 0; r < rows; r += 1) {
            const rh = rowHeights[r];
            for (let c = 0; c < cols; c += 1) {
                const m = r * cols + c + 1;
                if (m > 12) break;
                const mx = padX + c * (colW + colGap);
                const mSlices = slicesByMonth.get(m) || [];
                const mLayout = chosenLayout.monthLayoutsByNum.get(m);
                const tone = monthTones[(m - 1) % monthTones.length];

                drawChecklistCard(ctx, {
                    x: mx,
                    y: rowY,
                    w: colW,
                    h: rh,
                    stats,
                    slices: mSlices,
                    monthNum: m,
                    tone,
                    fontSize: chosenLayout.fontSize,
                    lineH: chosenLayout.lineH,
                    headerH: monthHeaderH,
                    headerInset,
                    rowPadY: chosenLayout.rowPadY,
                    rowPadX,
                    checkColW,
                    checkGap,
                    dateColW,
                    dateGap,
                    isStory,
                    monthLayouts: mLayout ? mLayout.items : [],
                });
            }
            rowY += rh + rowGap;
        }

        // 5. Cute Footer Legend & Domain Pill Stamp
        const footY = cardY + cardH - footerH - 4;
        ctx.save();
        ctx.setLineDash([7, 7]);
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padX + 6, footY);
        ctx.lineTo(padX + innerW - 6, footY);
        ctx.stroke();
        ctx.restore();

        const footCY = footY + (footerH - 8) / 2;
        const legFontSize = isStory ? 19 : 18;
        ctx.font = `600 ${legFontSize}px ${FONT_BODY}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        let lx = padX + 14;
        // Checked legend: circle checkbox with oversized rose tick
        drawCircleCheckbox(ctx, lx + 10, footCY, 8.6, 'full');
        ctx.fillStyle = '#334155';
        const l1 = 'ไปมาแล้ว';
        ctx.fillText(l1, lx + 28, footCY + 1);
        lx += 28 + ctx.measureText(l1).width + 26;

        // Unchecked legend: circle checkbox outline
        drawCircleCheckbox(ctx, lx + 10, footCY, 8.6, 'unchecked');
        ctx.fillStyle = '#334155';
        const l2 = 'ยังไม่ได้ไป';
        ctx.fillText(l2, lx + 28, footCY + 1);
        lx += 28 + ctx.measureText(l2).width + 26;

        // Uncheckable legend: muted sparkle
        drawSparkle(ctx, lx + 10, footCY, 9, '#94A3B8', 0.92);
        ctx.fillStyle = '#64748B';
        const l3 = 'ไม่มีรอบแฟนคลับ';
        ctx.fillText(l3, lx + 28, footCY + 1);

        // Domain pill stamp on right
        const domText = 'with-l.vercel.app/wrapped';
        ctx.font = `700 ${isStory ? 19 : 18}px ${FONT_DISPLAY}`;
        const domW = ctx.measureText(domText).width + 30;
        const domH = 34;
        const domX = padX + innerW - 6 - domW;
        const domY = footCY - domH / 2;
        fillRoundRect(ctx, domX, domY, domW, domH, domH / 2, '#F0F9FF');
        strokeRoundRect(ctx, domX, domY, domW, domH, domH / 2, '#BAE6FD', 1.8);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0369A1';
        ctx.fillText(domText, domX + domW / 2, footCY + 1);

        state.hasRenderedOnce = true;
    }

    function renderSummaryCard(canvas, format = state.format) {
        if (!canvas) return;
        const dims = getCanvasDims('summary', format);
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
            renderWrappedCard(dom.canvas, state.format, state.template);
            if (dom.previewDialog && dom.previewDialog.open && dom.dialogPreviewImg) {
                syncDialogImage();
            }
        });
    }

    function syncDialogImage() {
        if (!dom.canvas || !dom.dialogPreviewImg) return;
        const dims = getCanvasDims(state.template, state.format);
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
        const dims = getCanvasDims(state.template, state.format);
        return `L-Wrapped-2026-${dims.fileSuffix}.png`;
    }

    function canvasToPngBlob() {
        renderWrappedCard(dom.canvas, state.format, state.template);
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
        renderWrappedCard(dom.canvas, state.format, state.template);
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
                const visible = getFilteredSlices().filter((s) => isEventCheckable(s.event));
                const distinctEvents = new Set();
                visible.forEach((slice) => {
                    selectSliceDays(slice);
                    distinctEvents.add(slice.event.id);
                });
                state.lastClearedDays = null;
                saveState();
                syncAll();
                showStatus(`เลือกแล้ว ${distinctEvents.size} งานที่แสดงอยู่`);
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

        // Template switcher (studio + dialog)
        dom.templateBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextTemplate = btn.dataset.template;
                if (nextTemplate !== 'summary' && nextTemplate !== 'checklist') return;
                state.template = nextTemplate;
                saveState();
                syncSummaryAndCard();
            });
        });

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
