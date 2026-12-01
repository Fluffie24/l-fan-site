document.addEventListener('DOMContentLoaded', () => {
    /* ============ PLAYFUL FLOATING SKY PARTICLES ============ */
    const sparklesRoot = document.getElementById('sky-sparkles');
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (sparklesRoot && !prefersReducedMotion) {
        const iconClasses = [
            'fas fa-star',
            'fas fa-feather-pointed',
            'fas fa-wand-magic-sparkles',
            'fas fa-heart',
            'fas fa-dove',
        ];
        const colors = ['#38BDF8', '#0EA5E9', '#F472B6', '#FBBF24', '#60A5FA'];
        const count = window.innerWidth <= 768 ? 8 : 14;
        for (let i = 0; i < count; i += 1) {
            const sp = document.createElement('i');
            sp.className = `sky-particle ${iconClasses[i % iconClasses.length]}`;
            sp.setAttribute('aria-hidden', 'true');
            sp.style.color = colors[i % colors.length];
            sp.style.left = `${(i * (100 / count) + Math.random() * 6).toFixed(1)}vw`;
            sp.style.fontSize = `${(11 + Math.random() * 10).toFixed(0)}px`;
            sp.style.animationDuration = `${(11 + Math.random() * 11).toFixed(1)}s`;
            sp.style.animationDelay = `${(-Math.random() * 18).toFixed(1)}s`;
            sparklesRoot.appendChild(sp);
        }
    }

    /* ============ MOBILE MENU ============ */
    const hamburger = document.getElementById('hamburger');
    const mobileMenu = document.getElementById('mobile-menu');
    const closeMenuBtn = document.getElementById('close-menu');
    const menuOverlay = document.getElementById('menu-overlay');
    const mobileLinks = document.querySelectorAll('.mobile-nav-links a');

    function setMenuOpen(isOpen) {
        if (!mobileMenu || !menuOverlay) return;
        const wasOpen = mobileMenu.classList.contains('active');
        mobileMenu.classList.toggle('active', isOpen);
        menuOverlay.classList.toggle('active', isOpen);
        mobileMenu.setAttribute('aria-hidden', String(!isOpen));
        mobileMenu.inert = !isOpen;
        document.body.classList.toggle('no-scroll', isOpen);
        if (hamburger) {
            hamburger.setAttribute('aria-expanded', String(isOpen));
        }
        if (isOpen && !wasOpen) {
            const focusTarget = closeMenuBtn || mobileMenu.querySelector('a, button');
            if (focusTarget) focusTarget.focus();
        } else if (!isOpen && wasOpen && hamburger && mobileMenu.contains(document.activeElement)) {
            hamburger.focus();
        }
    }

    if (hamburger && mobileMenu && menuOverlay) {
        mobileMenu.inert = !mobileMenu.classList.contains('active');
        hamburger.addEventListener('click', () => {
            setMenuOpen(!mobileMenu.classList.contains('active'));
        });
        if (closeMenuBtn) {
            closeMenuBtn.addEventListener('click', () => setMenuOpen(false));
        }
        menuOverlay.addEventListener('click', () => setMenuOpen(false));
        mobileLinks.forEach((link) => {
            link.addEventListener('click', () => setMenuOpen(false));
        });
    }

    /* ============ NAVBAR SCROLL & SCROLL-SPY ============ */
    const nav = document.querySelector('nav:not(.footer-nav)');
    const backToTopBtn = document.getElementById('back-to-top');
    const spySections = document.querySelectorAll('header#hero, main section[id]');
    const spyNavLinks = document.querySelectorAll('.nav-links a[href^="#"], .mobile-nav-links a[href^="#"]');

    function handleScroll() {
        const y = window.scrollY;
        if (nav && !nav.dataset.alwaysSolid) {
            nav.classList.toggle('scrolled', y > 80);
        }
        if (backToTopBtn) {
            backToTopBtn.classList.toggle('visible', y > 420);
        }

        if (spySections.length > 0 && spyNavLinks.length > 0) {
            let currentId = 'hero';
            spySections.forEach((sec) => {
                const top = sec.offsetTop - 160;
                if (y >= top) {
                    currentId = sec.id;
                }
            });
            spyNavLinks.forEach((link) => {
                const isMatch = link.getAttribute('href') === `#${currentId}`;
                link.classList.toggle('active', isMatch);
                if (isMatch) {
                    link.setAttribute('aria-current', 'true');
                } else {
                    link.removeAttribute('aria-current');
                }
            });
        }
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    if (backToTopBtn) {
        backToTopBtn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    /* ============ SCROLL REVEAL ============ */
    const revealEls = Array.from(document.querySelectorAll('.reveal'));
    function revealInViewport() {
        const thresholdY = window.innerHeight + 100;
        revealEls.forEach((el) => {
            if (!el.classList.contains('is-visible')) {
                const rect = el.getBoundingClientRect();
                if (rect.top <= thresholdY && rect.bottom >= -100) {
                    el.classList.add('is-visible');
                }
            }
        });
    }

    if (revealEls.length > 0 && 'IntersectionObserver' in window) {
        const revealObserver = new IntersectionObserver(
            (entries, obs) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        obs.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0, rootMargin: '100px 0px 100px 0px' }
        );
        revealEls.forEach((el) => revealObserver.observe(el));
        window.addEventListener('scroll', revealInViewport, { passive: true });
        window.addEventListener('resize', revealInViewport, { passive: true });
        window.addEventListener('load', revealInViewport, { passive: true });
        revealInViewport();
    } else {
        revealEls.forEach((el) => el.classList.add('is-visible'));
    }

    /* ============ VINYL BGM PLAYER ============ */
    const vinylWidget = document.getElementById('vinyl-widget');
    const vinylBtn = document.getElementById('vinyl-record');
    const playIcon = document.getElementById('play-btn');
    const audio = document.getElementById('bg-music');

    if (vinylBtn && audio) {
        audio.volume = 0.2;

        function syncAudioUI(playing) {
            if (vinylWidget) {
                vinylWidget.classList.toggle('playing', playing);
            }
            vinylBtn.setAttribute('aria-pressed', String(playing));
            vinylBtn.setAttribute(
                'aria-label',
                playing ? 'หยุดเพลงประกอบ' : 'เล่นเพลงประกอบ'
            );
            if (playIcon) {
                playIcon.innerHTML = playing
                    ? '<i class="fas fa-pause"></i>'
                    : '<i class="fas fa-play"></i>';
            }
        }

        function toggleAudio() {
            if (audio.paused) {
                audio
                    .play()
                    .then(() => syncAudioUI(true))
                    .catch((err) => {
                        console.warn('Audio playback prevented:', err);
                        syncAudioUI(false);
                    });
            } else {
                audio.pause();
                syncAudioUI(false);
            }
        }

        vinylBtn.addEventListener('click', toggleAudio);
        audio.addEventListener('pause', () => syncAudioUI(false));
        audio.addEventListener('play', () => syncAudioUI(true));
    }

    /* ============ YOUTUBE EMBED & TOP-LAYER HELPERS ============ */
    let stopInlineHighlightVideo = () => {};

    function pauseBgMusic() {
        if (audio && !audio.paused) {
            audio.pause();
        }
    }

    function isPlainLeftClick(event) {
        return (
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
        );
    }

    function createYouTubeIframe(videoId, { title, startSeconds } = {}) {
        const params = new URLSearchParams({
            autoplay: '1',
            rel: '0',
            playsinline: '1',
        });
        if (Number.isInteger(startSeconds) && startSeconds > 0) {
            params.set('start', String(startSeconds));
        }

        const iframe = document.createElement('iframe');
        iframe.className = 'yt-embed-iframe';
        iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
        iframe.title = title ? `${title} — YouTube` : 'YouTube video player';
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        return iframe;
    }

    let supportsDisplayTransition;
    function canTransitionDisplay() {
        if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
        if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
            return false;
        }
        const probe = document.createElement('div');
        probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
        document.body.appendChild(probe);
        getComputedStyle(probe).display;
        probe.style.display = 'none';
        supportsDisplayTransition = getComputedStyle(probe).display === 'block';
        probe.remove();
        return supportsDisplayTransition;
    }

    function supportsTopLayerExit() {
        return Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
    }

    async function closeTopLayer(element) {
        if (!element || !element.open) return;
        if (!supportsTopLayerExit()) {
            element.setAttribute('data-closing', '');
            const animations = element.getAnimations({ subtree: true });
            if (animations.length > 0) {
                await Promise.race([
                    Promise.allSettled(animations.map((a) => a.finished)),
                    new Promise((resolve) => setTimeout(resolve, 400)),
                ]);
            }
            if (!element.hasAttribute('data-closing')) return;
            element.removeAttribute('data-closing');
        }
        if (element.open) {
            element.close();
        }
    }

    /* ============ AUTO AGE & YEARS ACTIVE (TEMPORAL + DURATION FORMAT) ============ */
    const ageEl = document.getElementById('l-age');
    if (ageEl) {
        const now = new Date();
        let age = now.getFullYear() - 2003;
        const hadBirthday =
            now.getMonth() > 1 || (now.getMonth() === 1 && now.getDate() >= 13);
        if (!hadBirthday) {
            age -= 1;
        }
        ageEl.textContent = String(age);
    }

    const tenureEl = document.getElementById('l-tenure');
    if (tenureEl) {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Bangkok',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        })
            .format(new Date())
            .split('-')
            .map(Number);

        let years = parts[0] - 2022;
        let months = parts[1] - 10;
        let days = parts[2] - 30;

        if (days < 0) {
            const prevMonthDays = new Date(Date.UTC(parts[0], parts[1] - 1, 0)).getUTCDate();
            days += prevMonthDays;
            months -= 1;
        }
        if (months < 0) {
            months += 12;
            years -= 1;
        }

        if (years >= 0) {
            if (typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function') {
                tenureEl.textContent = new Intl.DurationFormat('th', { style: 'long' }).format({
                    years,
                    months,
                    days,
                });
            } else {
                const segs = [];
                if (years > 0) segs.push(`${years} ปี`);
                if (months > 0) segs.push(`${months} เดือน`);
                if (days > 0 || segs.length === 0) segs.push(`${days} วัน`);
                tenureEl.textContent = segs.join(' ');
            }
        }
    }

    /* ============ FACTS CAROUSEL (MOBILE) & PAGINATION (DESKTOP/TABLET) ============ */
    const factsGrid = document.querySelector('.facts-grid');
    const factsDotsRoot = document.getElementById('facts-dots');
    if (factsGrid) {
        const factCards = Array.from(factsGrid.querySelectorAll('.fact-card'));

        if (factsDotsRoot) {
            const dots = factCards.map((_, idx) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = idx === 0 ? 'fact-dot active' : 'fact-dot';
                dot.setAttribute('aria-label', `Fact ${idx + 1}`);
                dot.addEventListener('click', () => {
                    factCards[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
                });
                factsDotsRoot.appendChild(dot);
                return dot;
            });

            let dotRaf = null;
            const updateActiveFactDot = () => {
                dotRaf = null;
                const gridRect = factsGrid.getBoundingClientRect();
                let closestIdx = 0;
                let closestDist = Infinity;
                factCards.forEach((card, idx) => {
                    const dist = Math.abs(card.getBoundingClientRect().left - gridRect.left);
                    if (dist < closestDist) {
                        closestDist = dist;
                        closestIdx = idx;
                    }
                });
                dots.forEach((d, idx) => d.classList.toggle('active', idx === closestIdx));
            };

            factsGrid.addEventListener('scroll', () => {
                if (!dotRaf) {
                    dotRaf = requestAnimationFrame(updateActiveFactDot);
                }
            }, { passive: true });
        }

        const factsPager = document.getElementById('facts-pager');
        const factsPrev = document.getElementById('facts-prev');
        const factsNext = document.getElementById('facts-next');
        const factsPageNums = document.getElementById('facts-page-nums');
        const factsPageStatus = document.getElementById('facts-page-status');

        if (factsPager && factsPrev && factsNext && factsPageNums) {
            const mobileFactsMq = window.matchMedia('(max-width: 768px)');
            const tabletFactsMq = window.matchMedia('(max-width: 1040px)');
            let currentFactsPage = 0;
            let renderedTotalPages = 0;

            function getFactsPerPage() {
                if (mobileFactsMq.matches) return 0;
                return tabletFactsMq.matches ? 6 : 8;
            }

            function renderFactsPage(announce = false) {
                const perPage = getFactsPerPage();
                if (perPage === 0) {
                    factCards.forEach((card) => { card.hidden = false; });
                    return;
                }

                const totalPages = Math.max(1, Math.ceil(factCards.length / perPage));
                if (currentFactsPage >= totalPages) {
                    currentFactsPage = totalPages - 1;
                }

                const start = currentFactsPage * perPage;
                const end = start + perPage;
                factCards.forEach((card, idx) => {
                    card.hidden = idx < start || idx >= end;
                });

                if (totalPages !== renderedTotalPages) {
                    renderedTotalPages = totalPages;
                    const buttons = Array.from({ length: totalPages }, (_, pageIdx) => {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'facts-page-num';
                        btn.textContent = String(pageIdx + 1);
                        btn.setAttribute('aria-label', `หน้า ${pageIdx + 1}`);
                        btn.addEventListener('click', () => {
                            if (pageIdx === currentFactsPage) return;
                            currentFactsPage = pageIdx;
                            renderFactsPage(true);
                        });
                        return btn;
                    });
                    factsPageNums.replaceChildren(...buttons);
                }

                Array.from(factsPageNums.children).forEach((btn, idx) => {
                    if (idx === currentFactsPage) {
                        btn.setAttribute('aria-current', 'page');
                    } else {
                        btn.removeAttribute('aria-current');
                    }
                });

                const prevWasFocused = document.activeElement === factsPrev;
                const nextWasFocused = document.activeElement === factsNext;
                factsPrev.disabled = currentFactsPage === 0;
                factsNext.disabled = currentFactsPage >= totalPages - 1;
                if (prevWasFocused && factsPrev.disabled && !factsNext.disabled) {
                    factsNext.focus();
                } else if (nextWasFocused && factsNext.disabled && !factsPrev.disabled) {
                    factsPrev.focus();
                }

                factsPager.hidden = totalPages <= 1;

                if (announce && factsPageStatus) {
                    factsPageStatus.textContent = `หน้า ${currentFactsPage + 1} จาก ${totalPages}`;
                }
            }

            factsPrev.addEventListener('click', () => {
                if (currentFactsPage > 0) {
                    currentFactsPage -= 1;
                    renderFactsPage(true);
                }
            });

            factsNext.addEventListener('click', () => {
                const perPage = getFactsPerPage();
                const totalPages = perPage > 0 ? Math.ceil(factCards.length / perPage) : 1;
                if (currentFactsPage < totalPages - 1) {
                    currentFactsPage += 1;
                    renderFactsPage(true);
                }
            });

            mobileFactsMq.addEventListener('change', () => renderFactsPage(false));
            tabletFactsMq.addEventListener('change', () => renderFactsPage(false));
            renderFactsPage(false);
        }
    }

    /* ============ HIGHLIGHTS VIDEO SWITCHER (INLINE YOUTUBE + COMING SOON) ============ */
    const mainDisplay = document.getElementById('main-video-display');
    const mainImg = document.getElementById('main-video-img');
    const comingSoonStage = document.getElementById('coming-soon-stage');
    const playOverlay = document.getElementById('main-play-overlay');
    const mainPlayer = document.getElementById('main-video-player');
    const mainActions = document.getElementById('main-video-actions');
    const mainExternal = document.getElementById('main-video-external');
    const mainStopBtn = document.getElementById('main-video-stop');
    const videoThumbs = Array.from(document.querySelectorAll('.video-thumb'));

    if (videoThumbs.length > 0) {
        const mainLink = document.getElementById('main-video-link');
        const infoContainer = document.getElementById('video-info');
        const infoTag = document.getElementById('video-tag');
        const infoTitle = document.getElementById('video-title');
        const counterEl = document.getElementById('video-counter');
        const discTabs = document.querySelectorAll('.disc-tab');
        const songPills = document.querySelectorAll('#discography-pills .song-pill');
        let currentIndex = 0;
        let switchTimer = null;
        let isInlinePlaying = false;
        let currentIsComingSoon = videoThumbs[0]?.dataset.comingSoon === 'true';
        let currentVideoId = videoThumbs[0]?.dataset.id || '';
        let currentTitleText = videoThumbs[0]?.dataset.title || '';

        function playInlineVideo(videoId, titleText) {
            if (!videoId || !mainPlayer) return;
            pauseBgMusic();
            mainPlayer.replaceChildren(createYouTubeIframe(videoId, { title: titleText }));
            mainPlayer.hidden = false;
            if (mainLink) mainLink.hidden = true;
            if (comingSoonStage) comingSoonStage.hidden = true;
            if (mainActions) mainActions.hidden = false;
            if (mainDisplay) mainDisplay.classList.add('is-playing');
            isInlinePlaying = true;
        }

        function stopInlineVideo({ restoreFocus = false } = {}) {
            if (mainPlayer) {
                mainPlayer.replaceChildren();
                mainPlayer.hidden = true;
            }
            if (mainActions) mainActions.hidden = true;
            if (mainDisplay) mainDisplay.classList.remove('is-playing');
            isInlinePlaying = false;
            if (!currentIsComingSoon && mainLink) {
                mainLink.hidden = false;
                if (restoreFocus) {
                    mainLink.focus();
                }
            }
        }

        stopInlineHighlightVideo = () => stopInlineVideo();

        if (mainLink) {
            mainLink.addEventListener('click', (event) => {
                if (currentIsComingSoon || mainLink.classList.contains('is-coming-soon')) {
                    event.preventDefault();
                    return;
                }
                if (isPlainLeftClick(event) && currentVideoId) {
                    event.preventDefault();
                    playInlineVideo(currentVideoId, currentTitleText);
                }
            });
        }

        if (mainStopBtn) {
            mainStopBtn.addEventListener('click', () => {
                stopInlineVideo({ restoreFocus: true });
            });
        }

        if (mainImg) {
            mainImg.addEventListener('load', () => {
                if (mainImg.naturalWidth === 120 && mainImg.src.includes('maxresdefault.jpg')) {
                    mainImg.src = mainImg.src.replace('maxresdefault.jpg', 'hqdefault.jpg');
                }
            });
        }

        function setMainThumbnail(videoId, altText) {
            if (!mainImg) return;
            mainImg.alt = altText || 'Highlight preview';
            mainImg.onerror = () => {
                mainImg.onerror = null;
                mainImg.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
            };
            mainImg.src = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
        }

        function selectVideo(index, shouldScrollIntoView = false) {
            const total = videoThumbs.length;
            currentIndex = (index + total) % total;
            const thumb = videoThumbs[currentIndex];
            const isComingSoon = thumb.dataset.comingSoon === 'true';
            const videoId = thumb.dataset.id || '';
            const tagText = thumb.dataset.tag || '';
            const titleText = thumb.dataset.title || '';

            currentIsComingSoon = isComingSoon;
            currentVideoId = videoId;
            currentTitleText = titleText;

            if (isComingSoon) {
                stopInlineVideo();
                if (comingSoonStage) comingSoonStage.hidden = false;
                if (mainImg) mainImg.hidden = true;
                if (playOverlay) playOverlay.hidden = true;
                if (mainDisplay) mainDisplay.classList.add('is-coming-soon');
                if (mainLink) {
                    mainLink.hidden = true;
                    mainLink.href = '#highlights';
                    mainLink.removeAttribute('target');
                    mainLink.removeAttribute('rel');
                    mainLink.classList.add('is-coming-soon');
                    mainLink.setAttribute('aria-disabled', 'true');
                    mainLink.setAttribute('aria-label', `${titleText} Coming Soon`);
                }
            } else {
                if (comingSoonStage) comingSoonStage.hidden = true;
                if (mainImg) mainImg.hidden = false;
                if (playOverlay) playOverlay.hidden = false;
                if (mainDisplay) mainDisplay.classList.remove('is-coming-soon');
                setMainThumbnail(videoId, titleText);
                const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
                if (mainLink) {
                    mainLink.href = watchUrl;
                    mainLink.setAttribute('target', '_blank');
                    mainLink.setAttribute('rel', 'noopener noreferrer');
                    mainLink.classList.remove('is-coming-soon');
                    mainLink.removeAttribute('aria-disabled');
                    mainLink.setAttribute('aria-label', `เล่นวิดีโอ ${titleText}`);
                }
                if (mainExternal) {
                    mainExternal.href = watchUrl;
                }
                if (isInlinePlaying) {
                    playInlineVideo(videoId, titleText);
                } else if (mainLink) {
                    mainLink.hidden = false;
                }
            }

            if (counterEl) {
                counterEl.textContent = `${String(currentIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
            }

            if (infoContainer) {
                infoContainer.classList.add('is-switching');
                clearTimeout(switchTimer);
                switchTimer = setTimeout(() => {
                    if (infoTag) infoTag.textContent = tagText;
                    if (infoTitle) infoTitle.textContent = titleText;
                    infoContainer.classList.remove('is-switching');
                }, 150);
            }

            videoThumbs.forEach((t, idx) => {
                const isActive = idx === currentIndex;
                t.classList.toggle('active', isActive);
                t.setAttribute('aria-selected', String(isActive));
            });

            songPills.forEach((pill) => {
                const isMatch = Number(pill.dataset.highlightIdx) === currentIndex;
                pill.classList.toggle('active', isMatch);
            });

            if (shouldScrollIntoView) {
                thumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            }
        }

        videoThumbs.forEach((thumb, idx) => {
            thumb.addEventListener('click', () => selectVideo(idx, true));
            thumb.addEventListener('keydown', (event) => {
                let targetIdx = null;
                if (event.key === 'ArrowRight') targetIdx = (idx + 1) % videoThumbs.length;
                else if (event.key === 'ArrowLeft') targetIdx = (idx - 1 + videoThumbs.length) % videoThumbs.length;
                else if (event.key === 'Home') targetIdx = 0;
                else if (event.key === 'End') targetIdx = videoThumbs.length - 1;
                if (targetIdx !== null) {
                    event.preventDefault();
                    selectVideo(targetIdx, true);
                    videoThumbs[targetIdx].focus();
                }
            });
        });

        const scrollLeftBtn = document.getElementById('scroll-left');
        const scrollRightBtn = document.getElementById('scroll-right');
        if (scrollLeftBtn) {
            scrollLeftBtn.addEventListener('click', () => selectVideo(currentIndex - 1, true));
        }
        if (scrollRightBtn) {
            scrollRightBtn.addEventListener('click', () => selectVideo(currentIndex + 1, true));
        }

        /* Discography filter & quick-jump to matching Highlight */
        discTabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const filter = tab.dataset.filter;
                discTabs.forEach((t) => {
                    const isActive = t === tab;
                    t.classList.toggle('active', isActive);
                    t.setAttribute('aria-selected', String(isActive));
                });
                songPills.forEach((pill) => {
                    const show = filter === 'all' || pill.classList.contains('is-center');
                    pill.hidden = !show;
                });
            });
        });

        songPills.forEach((pill) => {
            const idxAttr = pill.dataset.highlightIdx;
            if (idxAttr !== undefined) {
                pill.addEventListener('click', () => {
                    const targetIdx = Number(idxAttr);
                    if (!Number.isNaN(targetIdx)) {
                        selectVideo(targetIdx, true);
                        const stage = document.querySelector('.highlights-stage');
                        if (stage) {
                            stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                    }
                });
            }
        });
    }

    /* ============ CLICK-TO-COPY WORK CONTACT ============ */
    const copyButtons = document.querySelectorAll('.copy-chip[data-copy]');
    copyButtons.forEach((btn) => {
        btn.addEventListener('click', async () => {
            const text = btn.dataset.copy;
            if (!text) return;
            const labelSpan = btn.querySelector('span');
            const copyIcon = btn.querySelector('.copy-icon');
            const originalText = labelSpan ? labelSpan.textContent : text;

            try {
                await navigator.clipboard.writeText(text);
            } catch {
                const tmp = document.createElement('textarea');
                tmp.value = text;
                tmp.style.position = 'fixed';
                tmp.style.opacity = '0';
                document.body.appendChild(tmp);
                tmp.select();
                document.execCommand('copy');
                tmp.remove();
            }

            btn.classList.add('copied');
            if (labelSpan) labelSpan.textContent = 'คัดลอกแล้ว!';
            if (copyIcon) copyIcon.className = 'fas fa-check copy-icon';

            clearTimeout(btn._copyTimer);
            btn._copyTimer = setTimeout(() => {
                btn.classList.remove('copied');
                if (labelSpan) labelSpan.textContent = originalText;
                if (copyIcon) copyIcon.className = 'far fa-copy copy-icon';
            }, 1600);
        });
    });

    /* ============ IAM48 NATIVE LIVE STATS & CATCH-UP WIDGET ============ */
    const iam48Widget = document.getElementById('iam48-widget');
    if (iam48Widget) {
        const gridEl = document.getElementById('iam48-grid');
        const statusEl = document.getElementById('iam48-status');
        const statusMsgEl = document.getElementById('iam48-status-msg');
        const retryBtn = document.getElementById('iam48-retry-btn');
        const footerEl = document.getElementById('iam48-footer');
        const moreBtn = document.getElementById('iam48-more-btn');
        const metaEl = document.getElementById('iam48-catchup-meta');
        const livePillEl = document.getElementById('iam48-live-pill');
        const bannerBgEl = document.getElementById('iam48-banner-bg');
        const avatarEl = document.getElementById('iam48-avatar');
        const nameEl = document.getElementById('iam48-name');
        const captionEl = document.getElementById('iam48-caption');

        const PAGE_SIZE = 6;
        let loadedCount = 0;
        let hasMore = false;
        let isLoading = false;
        let initialized = false;

        const exactFormatter = new Intl.NumberFormat('en');
        const dateFormatter = new Intl.DateTimeFormat('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Bangkok',
        });
        const timeFormatter = new Intl.DateTimeFormat('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Bangkok',
        });

        function formatReplayTimestamp(isoString) {
            if (!isoString) return '';
            const date = new Date(isoString);
            if (Number.isNaN(date.getTime())) return '';
            return `${dateFormatter.format(date)} · ${timeFormatter.format(date)}`;
        }

        function createReplayCard(video) {
            const link = document.createElement('a');
            link.className = 'iam48-replay-card';
            link.href = video.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';

            const timestampLabel = formatReplayTimestamp(video.publishedAt);
            const ariaTitle = video.title
                ? `Watch "${video.title}" (${timestampLabel}) on iAM48`
                : `Watch L BNK48 live replay (${timestampLabel}) on iAM48`;
            link.setAttribute('aria-label', ariaTitle);

            if (video.thumbnail) {
                const img = document.createElement('img');
                img.src = video.thumbnail;
                img.alt = video.title || `L BNK48 iAM48 live ${timestampLabel}`;
                img.width = 300;
                img.height = 400;
                img.loading = 'lazy';
                img.decoding = 'async';
                link.appendChild(img);
            }

            const scrim = document.createElement('div');
            scrim.className = 'iam48-replay-scrim';
            scrim.setAttribute('aria-hidden', 'true');
            link.appendChild(scrim);

            if (video.isLive) {
                const liveBadge = document.createElement('span');
                liveBadge.className = 'iam48-replay-badge is-live';
                liveBadge.textContent = 'LIVE';
                link.appendChild(liveBadge);
            }

            const playCircle = document.createElement('span');
            playCircle.className = 'iam48-replay-play';
            playCircle.setAttribute('aria-hidden', 'true');
            const playIconEl = document.createElement('i');
            playIconEl.className = 'fas fa-play';
            playCircle.appendChild(playIconEl);
            link.appendChild(playCircle);

            const info = document.createElement('div');
            info.className = 'iam48-replay-info';

            if (video.title) {
                const titleEl = document.createElement('span');
                titleEl.className = 'iam48-replay-title';
                titleEl.textContent = video.title;
                info.appendChild(titleEl);
            }

            if (timestampLabel) {
                const dateEl = document.createElement('span');
                dateEl.className = 'iam48-replay-date';
                dateEl.textContent = timestampLabel;
                info.appendChild(dateEl);
            }

            link.appendChild(info);
            return link;
        }

        function applyProfile(profile) {
            if (!profile) return;
            if (profile.displayName && nameEl) {
                nameEl.textContent = `${profile.displayName} BNK48`;
            }
            if (profile.caption && captionEl) {
                captionEl.textContent = profile.caption;
                captionEl.title = profile.caption;
            }
            if (profile.avatar && avatarEl) {
                avatarEl.src = profile.avatar;
            }
            if (profile.cover && bannerBgEl) {
                bannerBgEl.style.backgroundImage = `url("${profile.cover}")`;
            }
            if (profile.stats) {
                Object.entries(profile.stats).forEach(([key, value]) => {
                    const dd = iam48Widget.querySelector(`[data-stat="${key}"]`);
                    if (dd && typeof value === 'number' && Number.isFinite(value)) {
                        dd.textContent = exactFormatter.format(value);
                    }
                });
            }
        }

        function renderSkeletons(count) {
            if (!gridEl) return;
            const nodes = Array.from({ length: count }, () => {
                const el = document.createElement('div');
                el.className = 'iam48-skeleton';
                el.setAttribute('aria-hidden', 'true');
                return el;
            });
            gridEl.replaceChildren(...nodes);
            gridEl.hidden = false;
            gridEl.setAttribute('aria-busy', 'true');
        }

        async function fetchIam48Page(skip) {
            const params = new URLSearchParams({
                skip: String(skip),
                take: String(PAGE_SIZE),
            });
            const fetchOptions = {
                headers: { Accept: 'application/json' },
            };
            if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
                fetchOptions.signal = AbortSignal.timeout(9000);
            }
            const response = await fetch(`/api/iam48?${params.toString()}`, fetchOptions);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return response.json();
        }

        async function loadIam48(isLoadMore = false) {
            if (isLoading) return;
            isLoading = true;

            if (!isLoadMore) {
                loadedCount = 0;
                if (statusEl) statusEl.hidden = true;
                if (footerEl) footerEl.hidden = true;
                renderSkeletons(PAGE_SIZE);
                if (metaEl) metaEl.textContent = 'กำลังโหลดรายการไลฟ์...';
            } else if (moreBtn) {
                moreBtn.disabled = true;
                moreBtn.textContent = 'กำลังโหลด...';
            }

            try {
                const data = await fetchIam48Page(isLoadMore ? loadedCount : 0);
                if (!isLoadMore && data.profile) {
                    applyProfile(data.profile);
                }

                const videos = Array.isArray(data.videos) ? data.videos : [];
                hasMore = Boolean(data.hasMore);

                if (!isLoadMore) {
                    const isCurrentlyLive = videos.some((v) => v.isLive);
                    if (livePillEl) livePillEl.hidden = !isCurrentlyLive;
                }

                if (gridEl) {
                    const cards = videos.map(createReplayCard);
                    if (!isLoadMore) {
                        if (cards.length > 0) {
                            gridEl.replaceChildren(...cards);
                            gridEl.hidden = false;
                            if (statusEl) statusEl.hidden = true;
                        } else {
                            gridEl.replaceChildren();
                            gridEl.hidden = true;
                            if (statusMsgEl) {
                                statusMsgEl.textContent = 'ยังไม่มีรายการไลฟ์ย้อนหลังบน iAM48';
                            }
                            if (statusEl) statusEl.hidden = false;
                        }
                    } else if (cards.length > 0) {
                        const fragment = document.createDocumentFragment();
                        cards.forEach((card) => fragment.appendChild(card));
                        gridEl.appendChild(fragment);
                    }
                    gridEl.setAttribute('aria-busy', 'false');
                }

                loadedCount += videos.length;
                if (metaEl) {
                    metaEl.textContent = loadedCount > 0
                        ? `แสดง ${loadedCount} ไลฟ์ล่าสุด (เวลาประเทศไทย)`
                        : 'ไม่พบรายการไลฟ์';
                }

                if (footerEl) {
                    footerEl.hidden = !hasMore;
                }
                if (moreBtn) {
                    moreBtn.disabled = false;
                    moreBtn.replaceChildren(
                        document.createTextNode('โหลดย้อนหลังเพิ่มเติม '),
                        Object.assign(document.createElement('i'), {
                            className: 'fas fa-chevron-down',
                        })
                    );
                    const icon = moreBtn.querySelector('i');
                    if (icon) icon.setAttribute('aria-hidden', 'true');
                }
            } catch (err) {
                const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
                if (!isLoadMore) {
                    if (gridEl) {
                        gridEl.replaceChildren();
                        gridEl.hidden = true;
                        gridEl.setAttribute('aria-busy', 'false');
                    }
                    if (metaEl) metaEl.textContent = 'โหลดข้อมูลไม่สำเร็จ';
                    if (statusMsgEl) {
                        statusMsgEl.textContent = isTimeout
                            ? 'เชื่อมต่อ iAM48 ช้าเกินกำหนด กรุณาลองอีกครั้งหรือเปิดหน้า iAM48 โดยตรง'
                            : 'ไม่สามารถโหลดข้อมูลจาก iAM48 ได้ในขณะนี้ กรุณาลองอีกครั้งหรือเปิดหน้า iAM48 โดยตรง';
                    }
                    if (statusEl) statusEl.hidden = false;
                    if (footerEl) footerEl.hidden = true;
                } else if (moreBtn) {
                    moreBtn.disabled = false;
                    moreBtn.textContent = 'โหลดไม่สำเร็จ · ลองอีกครั้ง';
                }
            } finally {
                isLoading = false;
            }
        }

        if (retryBtn) {
            retryBtn.addEventListener('click', () => loadIam48(false));
        }
        if (moreBtn) {
            moreBtn.addEventListener('click', () => loadIam48(true));
        }

        const startLoad = () => {
            if (initialized) return;
            initialized = true;
            loadIam48(false);
        };

        if ('IntersectionObserver' in window) {
            const widgetObserver = new IntersectionObserver(
                (entries, obs) => {
                    if (entries.some((entry) => entry.isIntersecting)) {
                        obs.disconnect();
                        startLoad();
                    }
                },
                { rootMargin: '260px 0px' }
            );
            widgetObserver.observe(iam48Widget);
        } else {
            startLoad();
        }
    }

    /* ============ LAZY-LOAD INSTAGRAM & TIKTOK EMBED SCRIPTS ============ */
    const feedsSplit = document.getElementById('feeds-split');
    if (feedsSplit) {
        let embedsInjected = false;
        const injectFeedScripts = () => {
            if (embedsInjected) return;
            embedsInjected = true;
            ['https://elfsightcdn.com/platform.js', 'https://www.tiktok.com/embed.js'].forEach((src) => {
                if (document.querySelector(`script[src="${src}"]`)) return;
                const s = document.createElement('script');
                s.src = src;
                s.async = true;
                document.body.appendChild(s);
            });
        };

        if ('IntersectionObserver' in window) {
            const feedObserver = new IntersectionObserver(
                (entries, obs) => {
                    if (entries.some((entry) => entry.isIntersecting)) {
                        obs.disconnect();
                        injectFeedScripts();
                    }
                },
                { rootMargin: '400px 0px' }
            );
            feedObserver.observe(feedsSplit);
        } else {
            injectFeedScripts();
        }
    }

    /* ============ COMPACT GALLERY STRIP & NATIVE <DIALOG> LIGHTBOX ============ */
    const galleryStrip = document.getElementById('gallery-strip');
    const galleryDialog = document.getElementById('gallery-lightbox');
    if (galleryStrip) {
        const galleryTabs = document.querySelectorAll('.gallery-tab');
        const galleryTiles = Array.from(galleryStrip.querySelectorAll('.gallery-tile'));
        const galleryCountEl = document.getElementById('gallery-count');
        const prevScrollBtn = document.getElementById('gallery-prev');
        const nextScrollBtn = document.getElementById('gallery-next');

        const lbImg = document.getElementById('lightbox-img');
        const lbTitle = document.getElementById('lightbox-title');
        const lbCat = document.getElementById('lightbox-cat');
        const lbCounter = document.getElementById('lightbox-counter');
        const lbClose = document.getElementById('lightbox-close');
        const lbPrev = document.getElementById('lightbox-prev');
        const lbNext = document.getElementById('lightbox-next');

        let visibleTiles = galleryTiles;
        let activeLightboxIdx = 0;

        function applyGalleryFilter(filter) {
            visibleTiles = galleryTiles.filter((tile) => {
                const match = filter === 'all' || tile.dataset.category === filter;
                tile.hidden = !match;
                return match;
            });
            if (galleryCountEl) {
                galleryCountEl.textContent = `${visibleTiles.length} รูป`;
            }
            galleryStrip.scrollTo({ left: 0, behavior: 'smooth' });
        }

        galleryTabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const filter = tab.dataset.galleryFilter || 'all';
                galleryTabs.forEach((t) => {
                    const isActive = t === tab;
                    t.classList.toggle('active', isActive);
                    t.setAttribute('aria-selected', String(isActive));
                });
                applyGalleryFilter(filter);
            });
        });

        const scrollStep = () => Math.max(240, Math.round(galleryStrip.clientWidth * 0.72));
        if (prevScrollBtn) {
            prevScrollBtn.addEventListener('click', () => {
                galleryStrip.scrollBy({ left: -scrollStep(), behavior: 'smooth' });
            });
        }
        if (nextScrollBtn) {
            nextScrollBtn.addEventListener('click', () => {
                galleryStrip.scrollBy({ left: scrollStep(), behavior: 'smooth' });
            });
        }

        function showLightboxAt(index) {
            if (!galleryDialog || visibleTiles.length === 0) return;
            const total = visibleTiles.length;
            activeLightboxIdx = (index + total) % total;
            const tile = visibleTiles[activeLightboxIdx];
            const src = tile.dataset.full || tile.querySelector('img')?.src || '';
            const label = tile.dataset.label || 'L BNK48';
            const catLabel = tile.dataset.catLabel || 'Gallery';

            if (lbImg) {
                lbImg.src = src;
                lbImg.alt = `${label} — L BNK48`;
            }
            if (lbTitle) lbTitle.textContent = label;
            if (lbCat) lbCat.textContent = catLabel;
            if (lbCounter) {
                lbCounter.textContent = `${String(activeLightboxIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
            }
        }

        galleryTiles.forEach((tile) => {
            tile.addEventListener('click', () => {
                const idx = visibleTiles.indexOf(tile);
                if (idx === -1 || !galleryDialog) return;
                showLightboxAt(idx);
                if (!galleryDialog.open) {
                    galleryDialog.showModal();
                }
            });
        });

        if (galleryDialog) {
            if (lbClose) {
                lbClose.addEventListener('click', () => galleryDialog.close());
            }
            if (lbPrev) {
                lbPrev.addEventListener('click', () => showLightboxAt(activeLightboxIdx - 1));
            }
            if (lbNext) {
                lbNext.addEventListener('click', () => showLightboxAt(activeLightboxIdx + 1));
            }

            // Fallback for browsers without <dialog closedby="any"> support (e.g., Safari)
            if (!('closedBy' in HTMLDialogElement.prototype)) {
                galleryDialog.addEventListener('click', (event) => {
                    if (event.target !== galleryDialog) return;
                    const rect = galleryDialog.getBoundingClientRect();
                    const isDialogContent =
                        rect.top <= event.clientY &&
                        event.clientY <= rect.top + rect.height &&
                        rect.left <= event.clientX &&
                        event.clientX <= rect.left + rect.width;
                    if (!isDialogContent) {
                        galleryDialog.close();
                    }
                });
            }

            galleryDialog.addEventListener('keydown', (event) => {
                if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    showLightboxAt(activeLightboxIdx - 1);
                } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    showLightboxAt(activeLightboxIdx + 1);
                }
            });
        }
    }

    /* ============ NATIVE <DIALOG> YOUTUBE VIDEO MODAL ============ */
    const videoDialog = document.getElementById('video-lightbox');
    const videoModalPlayer = document.getElementById('video-modal-player');
    const videoModalTitle = document.getElementById('video-modal-title');
    const videoModalTag = document.getElementById('video-modal-tag');
    const videoModalExternal = document.getElementById('video-modal-external');
    const videoModalClose = document.getElementById('video-modal-close');
    const ytModalTriggers = document.querySelectorAll('[data-yt-modal][data-yt-id]');

    if (videoDialog && videoModalPlayer && ytModalTriggers.length > 0) {
        ytModalTriggers.forEach((trigger) => {
            trigger.addEventListener('click', (event) => {
                if (!isPlainLeftClick(event)) return;
                const videoId = trigger.dataset.ytId;
                if (!videoId) return;

                event.preventDefault();
                stopInlineHighlightVideo();
                pauseBgMusic();

                const startSeconds = Number.parseInt(trigger.dataset.ytStart || '0', 10);
                const title = trigger.dataset.ytTitle || trigger.textContent.trim() || 'YouTube Video';
                const tag = trigger.dataset.ytTag || 'YouTube';

                if (videoModalTag) videoModalTag.textContent = tag;
                if (videoModalTitle) videoModalTitle.textContent = title;
                if (videoModalExternal) {
                    videoModalExternal.href = trigger.href || `https://www.youtube.com/watch?v=${videoId}`;
                }

                videoModalPlayer.replaceChildren(
                    createYouTubeIframe(videoId, { title, startSeconds })
                );

                videoDialog.removeAttribute('data-closing');
                if (!videoDialog.open) {
                    videoDialog.showModal();
                }
            });
        });

        if (videoModalClose) {
            videoModalClose.addEventListener('click', () => closeTopLayer(videoDialog));
        }

        videoDialog.addEventListener('cancel', (event) => {
            event.preventDefault();
            closeTopLayer(videoDialog);
        });

        if (!('closedBy' in HTMLDialogElement.prototype)) {
            videoDialog.addEventListener('click', (event) => {
                if (event.target !== videoDialog) return;
                const rect = videoDialog.getBoundingClientRect();
                const isDialogContent =
                    rect.top <= event.clientY &&
                    event.clientY <= rect.top + rect.height &&
                    rect.left <= event.clientX &&
                    event.clientX <= rect.left + rect.width;
                if (!isDialogContent) {
                    closeTopLayer(videoDialog);
                }
            });
        }

        videoDialog.addEventListener('close', () => {
            videoDialog.removeAttribute('data-closing');
            videoModalPlayer.replaceChildren();
        });
    }

    /* ============ HERO BADGE CAROUSEL (MOBILE SWIPE) ============ */
    const heroBadgesTrack = document.getElementById('hero-badges-track');
    const heroBadgeSlides = heroBadgesTrack ? Array.from(heroBadgesTrack.querySelectorAll('.hero-badge-slide')) : [];
    const heroBadgesStatus = document.getElementById('hero-badges-status');

    if (heroBadgesTrack && heroBadgeSlides.length > 0 && heroBadgesStatus) {
        let lastSettledIndex = 0;
        let badgeSettleTimer = 0;

        function getNearestSlideIndex() {
            const trackCenter = heroBadgesTrack.scrollLeft + heroBadgesTrack.clientWidth / 2;
            let bestIndex = 0;
            let bestDistance = Infinity;
            heroBadgeSlides.forEach((slide, idx) => {
                const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
                const dist = Math.abs(slideCenter - trackCenter);
                if (dist < bestDistance) {
                    bestDistance = dist;
                    bestIndex = idx;
                }
            });
            return bestIndex;
        }

        function handleBadgeSettle() {
            const settledIndex = getNearestSlideIndex();
            if (settledIndex !== lastSettledIndex) {
                lastSettledIndex = settledIndex;
                const label = heroBadgeSlides[settledIndex].dataset.badgeLabel || '';
                heroBadgesStatus.textContent = `การ์ด ${settledIndex + 1} จาก ${heroBadgeSlides.length}: ${label}`;
            }
        }

        if ('onscrollend' in window) {
            heroBadgesTrack.addEventListener('scrollend', handleBadgeSettle);
        } else {
            heroBadgesTrack.addEventListener('scroll', () => {
                window.clearTimeout(badgeSettleTimer);
                badgeSettleTimer = window.setTimeout(handleBadgeSettle, 140);
            }, { passive: true });
        }
    }

    /* ============ GLOBAL ESCAPE KEY HANDLER ============ */
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            if (mobileMenu && mobileMenu.classList.contains('active')) {
                setMenuOpen(false);
            }
        }
    });
});
