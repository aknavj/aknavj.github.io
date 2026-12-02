/* ==========================================================================
   AKNAVJ — site interactions
   Mobile nav · gallery lightbox · article contents
   All features are guarded by element presence, so one file serves every page.
   ========================================================================== */
(function () {
    'use strict';

    /* mobile nav */
    var toggle = document.getElementById('nav-toggle');
    var links = document.getElementById('nav-links');
    if (toggle && links) {
        var mobileNav = window.matchMedia('(max-width: 760px)');
        toggle.hidden = false;

        function setMenu(open) {
            links.hidden = mobileNav.matches && !open;
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        }

        function syncMenu() {
            if (mobileNav.matches && links.contains(document.activeElement)) toggle.focus();
            if (!mobileNav.matches && document.activeElement === toggle) links.querySelector('a').focus();
            setMenu(false);
        }

        syncMenu();
        mobileNav.addEventListener('change', syncMenu);
        toggle.addEventListener('click', function () {
            setMenu(toggle.getAttribute('aria-expanded') !== 'true');
        });
        links.querySelectorAll('a').forEach(function (a) {
            a.addEventListener('click', function () { setMenu(false); });
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && mobileNav.matches && !links.hidden) {
                setMenu(false);
                toggle.focus();
            }
        });
    }

    /*  gallery lightbox  */
    var gallery = document.getElementById('gallery');
    var lightbox = document.getElementById('lightbox');
    if (gallery && lightbox) {
        var items = Array.prototype.slice.call(gallery.querySelectorAll('.gallery-item'));
        var lbImg = document.getElementById('lb-img');
        var lbVideo = document.getElementById('lb-video');
        var lbYouTube = document.getElementById('lb-youtube');
        var lbCap = document.getElementById('lb-cap');
        var lbCounter = document.getElementById('lb-counter');
        var lbStatus = document.getElementById('lb-status');
        var current = 0;
        var lastFocus = null;
        var inertElements = [];
        var previousOverflow = '';

        function stopLbVideo() {
            if (lbVideo) { lbVideo.pause(); lbVideo.removeAttribute('src'); lbVideo.load(); lbVideo.hidden = true; }
        }

        function stopLbYouTube() {
            if (lbYouTube) { lbYouTube.innerHTML = ''; lbYouTube.hidden = true; }
        }

        function render(i) {
            current = (i + items.length) % items.length;
            var el = items[current];
            var full = el.getAttribute('data-full');
            var type = el.getAttribute('data-type');
            var title = el.getAttribute('data-title') || '';
            var caption = el.getAttribute('data-caption') || '';

            stopLbVideo();
            stopLbYouTube();
            lbStatus.textContent = '';
            lbImg.hidden = true;
            lbImg.removeAttribute('src');

            if (type === 'video' && lbVideo) {
                lbVideo.hidden = false;
                lbVideo.setAttribute('src', full);
                var pr = lbVideo.play();
                if (pr && pr.catch) pr.catch(function () {
                    if (lbVideo.hidden) return;
                    lbStatus.textContent = 'Playback did not start. Use the video controls to play.';
                });
            } else if (type === 'youtube' && lbYouTube) {
                lbYouTube.hidden = false;
                lbYouTube.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' +
                    encodeURIComponent(full) + '?autoplay=1&rel=0&playsinline=1&modestbranding=1" ' +
                    'title="' + title.replace(/"/g, '') + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
            } else {
                lbImg.hidden = false;
                lbImg.setAttribute('src', full);
                lbImg.setAttribute('alt', title);
            }
            lbCap.textContent = title + (caption ? ' — ' + caption : '');
            lbCounter.textContent = (current + 1) + ' / ' + items.length;
        }

        function open(i) {
            lastFocus = document.activeElement;
            render(i);
            lightbox.classList.add('open');
            lightbox.setAttribute('aria-hidden', 'false');
            previousOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
            inertElements = Array.prototype.slice.call(document.querySelectorAll('.site-nav, #main-content, .site-footer, .skip-link')).filter(function (el) {
                return !el.inert;
            });
            inertElements.forEach(function (el) { el.inert = true; });
            var closeBtn = document.getElementById('lb-close');
            if (closeBtn) closeBtn.focus();
        }

        function close() {
            lightbox.classList.remove('open');
            lightbox.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = previousOverflow;
            inertElements.forEach(function (el) { el.inert = false; });
            stopLbVideo();
            stopLbYouTube();
            if (lastFocus) lastFocus.focus();
        }

        items.forEach(function (el, i) {
            el.addEventListener('click', function () { open(i); });
            if (el.getAttribute('data-type') === 'video') {
                var thumb = el.querySelector('video');
                if (thumb && window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
                    el.addEventListener('mouseenter', function () {
                        var p = thumb.play();
                        if (p && p.catch) p.catch(function (error) {
                            console.warn('Gallery video preview could not play.', error);
                        });
                    });
                    el.addEventListener('mouseleave', function () {
                        thumb.pause(); thumb.currentTime = 0;
                    });
                }
            }
        });

        var next = document.getElementById('lb-next');
        var prev = document.getElementById('lb-prev');
        var closeEl = document.getElementById('lb-close');
        if (next) next.addEventListener('click', function () { render(current + 1); });
        if (prev) prev.addEventListener('click', function () { render(current - 1); });
        if (closeEl) closeEl.addEventListener('click', close);

        lightbox.addEventListener('click', function (e) {
            if (e.target === lightbox) close();
        });

        document.addEventListener('keydown', function (e) {
            if (!lightbox.classList.contains('open')) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                close();
            } else if (e.key === 'Tab') {
                if (e.shiftKey && document.activeElement === closeEl) {
                    e.preventDefault();
                    next.focus();
                } else if (!e.shiftKey && document.activeElement === next) {
                    e.preventDefault();
                    closeEl.focus();
                }
            } else if (e.target.tagName !== 'VIDEO' && e.key === 'ArrowRight') {
                e.preventDefault();
                render(current + 1);
            } else if (e.target.tagName !== 'VIDEO' && e.key === 'ArrowLeft') {
                e.preventDefault();
                render(current - 1);
            }
        });
    }

    var contents = document.getElementById('article-toc');
    if (contents) {
        var headings = document.querySelectorAll('#article-body h2[id]');
        if (headings.length >= 4) {
            var list = contents.querySelector('ol');
            headings.forEach(function (heading) {
                var item = document.createElement('li');
                var link = document.createElement('a');
                link.href = '#' + encodeURIComponent(heading.id);
                link.textContent = heading.textContent;
                item.appendChild(link);
                list.appendChild(item);
            });
            contents.hidden = false;
        }
    }

    /*  wrap wide tables in article body  */
    document.querySelectorAll('.article .prose table').forEach(function (tbl) {
        if (tbl.parentNode.classList.contains('table-wrap')) return;
        var wrap = document.createElement('div');
        wrap.className = 'table-wrap';
        tbl.parentNode.insertBefore(wrap, tbl);
        wrap.appendChild(tbl);
    });
})();
