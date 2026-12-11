/* ==========================================================================
   AKNAVJ — site interactions
   Mobile nav · media and source viewers · article contents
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

    function setupModal(modal, closeButton, onClose) {
        var lastFocus;
        var inertElements = [];
        var previousOverflow;

        function closeModal() {
            if (!modal.classList.contains('open')) return;
            modal.classList.remove('open');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = previousOverflow;
            inertElements.forEach(function (el) { el.inert = false; });
            if (onClose) onClose();
            if (lastFocus && lastFocus.isConnected) lastFocus.focus();
        }

        closeButton.addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', function (e) {
            if (!modal.classList.contains('open')) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                closeModal();
            } else if (e.key === 'Tab') {
                var focusable = Array.prototype.slice.call(modal.querySelectorAll(
                    'button, a[href], video[controls], iframe, [tabindex="0"]'
                )).filter(function (el) { return el.getClientRects().length && !el.disabled; });
                var first = focusable[0];
                var last = focusable[focusable.length - 1];
                if (!modal.contains(document.activeElement)) {
                    e.preventDefault();
                    (e.shiftKey ? last : first).focus();
                } else if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });

        return {
            open: function () {
                lastFocus = document.activeElement;
                previousOverflow = document.body.style.overflow;
                modal.classList.add('open');
                modal.setAttribute('aria-hidden', 'false');
                document.body.style.overflow = 'hidden';
                inertElements = Array.prototype.slice.call(document.querySelectorAll(
                    '.site-nav, #main-content, .site-footer, .skip-link'
                )).filter(function (el) { return !el.inert; });
                inertElements.forEach(function (el) { el.inert = true; });
                closeButton.focus();
            }
        };
    }

    /* YouTube links become inline players; images share the gallery's media viewer. */
    var lightbox = document.getElementById('lightbox');
    if (lightbox) {
        function youtubeVideo(link) {
            if (link.protocol !== 'https:' && link.protocol !== 'http:') return null;
            var host = link.hostname;
            var parts = link.pathname.split('/').filter(Boolean);
            var params = new URLSearchParams(link.search);
            var id;
            if (host === 'youtu.be' && parts.length === 1) {
                id = parts[0];
            } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com',
                'youtube-nocookie.com', 'www.youtube-nocookie.com'].indexOf(host) !== -1) {
                if (parts.length === 1 && parts[0] === 'watch') id = params.get('v');
                if (parts.length === 2 && ['embed', 'shorts', 'live'].indexOf(parts[0]) !== -1) id = parts[1];
            }
            if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
            var timestamp = params.get('start') || params.get('t') ||
                new URLSearchParams(link.hash.slice(1)).get('t');
            var start = 0;
            if (timestamp) {
                if (/^\d+$/.test(timestamp)) {
                    start = Number(timestamp);
                } else {
                    var time = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(timestamp);
                    if (!time) return null;
                    start = Number(time[1] || 0) * 3600 + Number(time[2] || 0) * 60 + Number(time[3] || 0);
                }
                if (!Number.isSafeInteger(start)) return null;
            }
            return { id: id, start: start };
        }

        var embedsAfter = new WeakMap();
        document.querySelectorAll('#main-content a[href]').forEach(function (link) {
            if (link.hasAttribute('download') || link.closest('.gallery-item, .video-embed')) return;
            var video = youtubeVideo(link);
            if (!video) return;
            var block = link.closest('p, li');
            if (!block) return;
            var image = link.querySelector('img');
            var title = link.textContent.trim() || (image && image.alt) || 'YouTube video';
            var standalone = block.children.length === 1 && block.firstElementChild === link &&
                block.textContent.trim() === link.textContent.trim();
            var figure = document.createElement('figure');
            figure.className = 'video-embed';
            var player = document.createElement('div');
            player.className = 'video-embed-player';
            var frame = youtubeFrame(video.id, video.start, title, false);
            frame.hidden = true;
            player.appendChild(frame);
            var poster = document.createElement('button');
            poster.type = 'button';
            poster.className = 'video-embed-poster';
            poster.setAttribute('aria-label', 'Play video: ' + title);
            var thumbnail = document.createElement('img');
            thumbnail.alt = '';
            thumbnail.loading = 'lazy';
            var usedFallback = false;
            var previewStatus;
            function fallbackThumbnail() {
                if (!usedFallback) {
                    usedFallback = true;
                    thumbnail.src = 'https://i.ytimg.com/vi/' + video.id + '/hqdefault.jpg';
                } else if (!previewStatus) {
                    thumbnail.hidden = true;
                    previewStatus = document.createElement('span');
                    previewStatus.className = 'video-embed-status';
                    previewStatus.setAttribute('role', 'status');
                    previewStatus.textContent = 'Preview image unavailable. Play the video or open the YouTube link below.';
                    poster.appendChild(previewStatus);
                }
            }
            thumbnail.addEventListener('error', fallbackThumbnail);
            thumbnail.addEventListener('load', function () {
                if (!usedFallback && thumbnail.naturalWidth <= 120) fallbackThumbnail();
            });
            thumbnail.src = 'https://i.ytimg.com/vi/' + video.id + '/maxresdefault.jpg';
            poster.appendChild(thumbnail);
            var playIcon = document.createElement('span');
            playIcon.className = 'video-embed-play';
            playIcon.setAttribute('aria-hidden', 'true');
            playIcon.textContent = '\u25b6';
            poster.appendChild(playIcon);
            poster.addEventListener('click', function () {
                var url = new URL(frame.src);
                url.searchParams.set('autoplay', '1');
                frame.loading = 'eager';
                frame.src = url.href;
                frame.hidden = false;
                poster.remove();
                frame.focus();
            });
            player.appendChild(poster);
            figure.appendChild(player);
            var caption = document.createElement('figcaption');
            if (standalone) {
                if (block.tagName === 'P') {
                    if (block.id) figure.id = block.id;
                    block.replaceWith(figure);
                } else {
                    block.classList.add('video-embed-item');
                    block.replaceChildren(figure);
                }
            } else {
                var label = document.createElement('span');
                Array.prototype.forEach.call(link.childNodes, function (node) {
                    label.appendChild(node.cloneNode(true));
                });
                link.replaceWith(label);
                if (block.tagName === 'LI') {
                    block.appendChild(figure);
                } else {
                    (embedsAfter.get(block) || block).insertAdjacentElement('afterend', figure);
                    embedsAfter.set(block, figure);
                }
            }
            link.textContent = title;
            caption.appendChild(link);
            figure.appendChild(caption);
        });

        document.querySelectorAll('#main-content img').forEach(function (img) {
            if (img.closest('button') || img.classList.contains('hero-image') ||
                img.closest('.katex') || img.getAttribute('alt') === '') return;
            var linkedImage = img.closest('a');
            if (linkedImage && !/\.(avif|gif|jpe?g|png|svg|webp)$/i.test(new URL(linkedImage.href).pathname)) return;
            var trigger = linkedImage || document.createElement('button');
            if (!linkedImage) trigger.type = 'button';
            trigger.classList.add('image-viewer-trigger');
            trigger.setAttribute('data-type', 'image');
            trigger.setAttribute('data-full', linkedImage ? linkedImage.href :
                (img.getAttribute('data-full') || img.currentSrc || img.src));
            trigger.setAttribute('data-title', img.alt || 'Image');
            trigger.setAttribute('aria-label', 'View image: ' + (img.alt || 'Image'));
            if (!linkedImage) {
                var image = img.closest('picture') || img;
                image.parentNode.insertBefore(trigger, image);
                trigger.appendChild(image);
            }
        });
        var items = Array.prototype.slice.call(document.querySelectorAll(
            '#main-content .gallery-item, #main-content .image-viewer-trigger'
        ));
        var lbImg = document.getElementById('lb-img');
        var lbVideo = document.getElementById('lb-video');
        var lbYouTube = document.getElementById('lb-youtube');
        var lbCap = document.getElementById('lb-cap');
        var lbCounter = document.getElementById('lb-counter');
        var lbStatus = document.getElementById('lb-status');
        var lbOriginal = document.getElementById('lb-original');
        var current = 0;

        function youtubeFrame(id, start, title, autoplay) {
            var params = new URLSearchParams({
                autoplay: autoplay ? '1' : '0', rel: '0', playsinline: '1', modestbranding: '1',
                start: start || '0'
            });
            var iframe = document.createElement('iframe');
            iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?' + params;
            iframe.title = title || 'YouTube video';
            iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
            iframe.allowFullscreen = true;
            iframe.loading = autoplay ? 'eager' : 'lazy';
            return iframe;
        }

        function stopLbVideo() {
            if (lbVideo) { lbVideo.pause(); lbVideo.removeAttribute('src'); lbVideo.load(); lbVideo.hidden = true; }
        }

        function stopLbYouTube() {
            if (lbYouTube) { lbYouTube.innerHTML = ''; lbYouTube.hidden = true; }
        }

        var mediaModal = setupModal(lightbox, document.getElementById('lb-close'), function () {
            stopLbVideo();
            stopLbYouTube();
            lbImg.removeAttribute('src');
        });
        lbImg.addEventListener('error', function () {
            if (!lbImg.hidden && lbImg.hasAttribute('src')) {
                lbStatus.textContent = 'This image could not be loaded.';
            }
        });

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
            if (lbOriginal) {
                lbOriginal.hidden = true;
                lbOriginal.removeAttribute('href');
            }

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
                var start = el.getAttribute('data-start') || '0';
                lbYouTube.appendChild(youtubeFrame(full, start, title, true));
                if (lbOriginal) {
                    lbOriginal.href = el.href || 'https://www.youtube.com/watch?v=' + encodeURIComponent(full) +
                        '&t=' + encodeURIComponent(start);
                    lbOriginal.hidden = false;
                }
            } else {
                lbImg.hidden = false;
                lbImg.setAttribute('src', full);
                lbImg.setAttribute('alt', title);
            }
            lbCap.textContent = title + (caption ? ' — ' + caption : '');
            lbCounter.textContent = (current + 1) + ' / ' + items.length;
            next.hidden = prev.hidden = items.length < 2;
        }

        function open(i) {
            render(i);
            mediaModal.open();
        }

        items.forEach(function (el, i) {
            el.setAttribute('aria-haspopup', 'dialog');
            el.setAttribute('aria-controls', 'lightbox');
            el.addEventListener('click', function (e) {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
                e.preventDefault();
                open(i);
            });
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
        if (next) next.addEventListener('click', function () { render(current + 1); });
        if (prev) prev.addEventListener('click', function () { render(current - 1); });

        lightbox.addEventListener('keydown', function (e) {
            if (e.target.tagName !== 'VIDEO' && e.key === 'ArrowRight') {
                e.preventDefault();
                render(current + 1);
            } else if (e.target.tagName !== 'VIDEO' && e.key === 'ArrowLeft') {
                e.preventDefault();
                render(current - 1);
            }
        });
    }

    /* GitHub source stays text, never executable HTML. Ordinary and modified links still work. */
    var sourceViewer = document.getElementById('source-viewer');
    if (sourceViewer) {
        var sourceTitle = document.getElementById('source-title');
        var sourceOriginal = document.getElementById('source-original');
        var sourceStatus = document.getElementById('source-status');
        var sourceCode = document.getElementById('source-code');
        var sourceRequest = null;
        var sourceModal = setupModal(sourceViewer, document.getElementById('source-close'), function () {
            if (sourceRequest) sourceRequest.abort();
            sourceRequest = null;
        });

        document.querySelectorAll('#article-body a[href]').forEach(function (link) {
            var url = new URL(link.href);
            var parts = url.pathname.split('/').filter(Boolean);
            var filename = parts[parts.length - 1];
            if (url.protocol !== 'https:' || url.hostname !== 'github.com' || parts[2] !== 'blob' ||
                parts.length < 5 || link.hasAttribute('download') || link.querySelector('img') ||
                !(/\.(c|cc|cpp|cxx|h|hh|hpp|hlsl|glsl|vert|frag|py|js|ts|json|md|txt|cmake|yml|yaml|toml|sh|ps1|html|css|xml|ini|cfg)$/i.test(filename) ||
                    /^(CMakeLists\.txt|Makefile|Dockerfile)$/i.test(filename))) return;
            var rawUrl = 'https://raw.githubusercontent.com/' + parts.slice(0, 2).concat(parts.slice(3)).join('/');
            var extension = filename.split('.').pop().toLowerCase();
            var language = ({
                c: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', h: 'cpp', hh: 'cpp', hpp: 'cpp',
                hlsl: 'cpp', glsl: 'cpp', vert: 'cpp', frag: 'cpp', py: 'python',
                js: 'javascript', ts: 'typescript', json: 'json', md: 'markdown',
                cmake: 'cmake', yml: 'yaml', yaml: 'yaml', toml: 'ini', sh: 'bash',
                ps1: 'powershell', html: 'xml', xml: 'xml', css: 'css', ini: 'ini', cfg: 'ini'
            })[extension];
            if (filename === 'CMakeLists.txt') language = 'cmake';
            if (filename === 'Makefile') language = 'makefile';
            if (filename === 'Dockerfile') language = 'dockerfile';
            link.setAttribute('aria-haspopup', 'dialog');
            link.setAttribute('aria-controls', 'source-viewer');
            if (!link.title) link.title = 'Preview source; Ctrl/Cmd-click to open on GitHub';
            link.classList.add('source-link');
            link.addEventListener('click', function (e) {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
                e.preventDefault();
                sourceTitle.textContent = filename;
                sourceOriginal.href = url.href;
                sourceStatus.textContent = 'Loading source from GitHub...';
                sourceCode.hidden = true;
                sourceCode.querySelector('code').textContent = '';
                sourceCode.querySelector('.source-numbers').textContent = '';
                sourceModal.open();
                var request = new AbortController();
                sourceRequest = request;
                var timedOut = false;
                var timeout = setTimeout(function () { timedOut = true; request.abort(); }, 15000);
                fetch(rawUrl, { signal: request.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
                    .then(function (response) {
                        if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status + '.');
                        if (Number(response.headers.get('content-length')) > 1048576) {
                            throw new Error('This file is too large to preview (1 MB limit).');
                        }
                        return response.text();
                    })
                    .then(function (text) {
                        if (request !== sourceRequest) return;
                        if (new TextEncoder().encode(text).length > 1048576) {
                            throw new Error('This file is too large to preview (1 MB limit).');
                        }
                        var selection = /^#L(\d+)(?:-L?(\d+))?$/.exec(url.hash);
                        var start = selection ? Number(selection[1]) : 0;
                        var end = selection ? Number(selection[2] || selection[1]) : 0;
                        var lines = text.split('\n');
                        var code = sourceCode.querySelector('code');
                        var highlighted = language && window.hljs && window.hljs.getLanguage(language);
                        if (highlighted) {
                            code.innerHTML = window.hljs.highlight(text, { language: language }).value;
                        } else {
                            code.textContent = text;
                        }
                        sourceCode.querySelector('.source-numbers').textContent = lines.map(function (_, index) {
                            return index + 1;
                        }).join('\n');
                        sourceCode.hidden = false;
                        var lineHeight = parseFloat(window.getComputedStyle(sourceCode).lineHeight);
                        var validSelection = start > 0 && start <= lines.length && end >= start;
                        code.style.setProperty('--source-highlight-start', (validSelection ? (start - 1) * lineHeight : 0) + 'px');
                        code.style.setProperty('--source-highlight-end', (validSelection ? Math.min(end, lines.length) * lineHeight : 0) + 'px');
                        sourceStatus.textContent = !text ? 'This file is empty.' : highlighted ?
                            'Read-only source preview with syntax highlighting.' :
                            'Read-only plain-text preview. Syntax highlighting is unavailable for this file.';
                        sourceCode.scrollTop = validSelection ? (start - 1) * lineHeight : 0;
                        sourceCode.scrollLeft = 0;
                    })
                    .catch(function (error) {
                        if (request !== sourceRequest) return;
                        sourceStatus.textContent = (timedOut ? 'Source preview timed out.' : 'Could not load source. ' + error.message) +
                            ' Use Open on GitHub to view the file.';
                    })
                    .finally(function () { clearTimeout(timeout); });
            });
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
