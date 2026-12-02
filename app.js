const DEFAULT_THUMB = "https://lh3.googleusercontent.com/aida-public/AB6AXuCYU1tgUo1HVlvVKqbjPyvMdEu1QeD-0DJgdlc_NZizO1MMTT4Au1CbMtcXze7xApFcL3m9n1NnHv1svw-LtrEfXD1RNN9gZO6gwlAkYL9A_byetE3dg6nLfwDdxug6S8ZL0gTFh8XUE3l1phEQNTJ3HMvh33wfsKnlOKBiUK-VRA8ZZKbG8UQKhggHEEWEGjUDuldumQAHrftHBlmsLNzSPKOvdKoaU7YOKPR0QWGNzGXb4i0yUsUR";

// ==========================================
// HYBRID SOURCE CONFIG (information.json + Worker)
// ==========================================
const INFO_JSON_URL = "./information.json";
const WORKER_URL = "https://" + "my-video-api.rabbipersonaluse" + ".workers.dev";
const SECRET_TOKEN = "AmarSecretKey12345";

// ==========================================
// ANTI-DOWNLOAD / SHORTCUT BLOCKING
// ==========================================
document.addEventListener("keydown", (e) => {
  if (
    (e.ctrlKey && (e.key === "s" || e.key === "S" || e.key === "u" || e.key === "U")) ||
    (e.ctrlKey && e.shiftKey && (e.key === "i" || e.key === "I" || e.key === "j" || e.key === "J")) ||
    e.key === "F12"
  ) {
    e.preventDefault();
  }
  if (e.code === "Space" && document.activeElement.tagName !== "INPUT" && currentVideoId) {
    e.preventDefault();
    togglePlayPause();
  }
});

// ==========================================
// AD CONFIGURATION (Loaded AFTER Video)
// ==========================================
const AD_CONFIG = {
  popunderSrc: "https://abscloud.org/1/e6025b2f6245af1cdbbac6851eb3c2b8",
  banner320x50: {
    key: "30c51d3b7b4e9f007e1f43dfab8ac5c0",
    src: "https://bauval.org/22/30c51d3b7b4e9f007e1f43dfab8ac5c0",
    width: 320,
    height: 50
  },
  banner300x250: {
    key: "6104d8b774691024892059d0fb55ac0e",
    src: "https://bauval.org/22/6104d8b774691024892059d0fb55ac0e",
    width: 300,
    height: 250
  },
  nativeBanner: {
    src: "https://bauval.org/21/3f70743394b4399becdcd9c770f010ac",
    everyVideos: 4
  },
  socialBarSrc: "https://bauval.org/14/3ca91c9f7c933c4e4dc00b0183cff8c1",
  popunderEverySwitches: 4
};

const SPEEDS = [1, 1.25, 1.5, 2];
let speedIdx = 0;

let videos = [];
let currentVideoId = null;
let activeCategory = "All";
let activeFeedFilter = "all";
let searchQuery = "";
let videoSwitchCount = 0;
let popunderLoadedCount = 0;
let isFloating = false;
let manualMiniMode = false;
let controlsVisible = false;
let overlayHideTimer = null;
let scrollRafId = null;
let ignoreNextScrollDock = false;
let isSeeking = false;

let userState = JSON.parse(localStorage.getItem("vs_user_state")) || {
  likes: {},
  dislikes: {},
  favorites: {},
  subscriptions: {}
};

function saveUserState() {
  localStorage.setItem("vs_user_state", JSON.stringify(userState));
}

function ensureAutoplay(player) {
  if (!player || !player.src) return;
  const attemptPlay = player.play();
  if (attemptPlay && typeof attemptPlay.catch === "function") {
    attemptPlay.catch(() => {
      const prevMuted = player.muted;
      player.muted = true;
      player.play().then(() => {
        updateMuteIcons(player.muted);
      }).catch(() => {
        player.muted = prevMuted;
      });
    });
  }
}

function formatShortTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function updateTimeAndProgress() {
  const player = document.getElementById("main-video-player");
  const curEl = document.getElementById("current-time-label");
  const durEl = document.getElementById("total-duration-label");
  const playerDurEl = document.getElementById("player-duration-label");
  const bar = document.getElementById("seek-progress-bar");

  const formattedDur = formatShortTime(player.duration);
  if (curEl) curEl.textContent = formatShortTime(player.currentTime);
  if (durEl) durEl.textContent = formattedDur;
  if (playerDurEl && Number.isFinite(player.duration) && player.duration > 0) {
    playerDurEl.textContent = formattedDur;
  }

  if (!isSeeking && bar && Number.isFinite(player.duration) && player.duration > 0) {
    bar.value = ((player.currentTime / player.duration) * 100).toFixed(2);
  }
}

function syncPlayPauseIcons() {
  const player = document.getElementById("main-video-player");
  const isPaused = player.paused || player.ended;

  document.querySelectorAll(".mini-icon-play, .ctrl-icon-play").forEach(el => {
    el.classList.toggle("hidden", !isPaused);
  });
  document.querySelectorAll(".mini-icon-pause, .ctrl-icon-pause").forEach(el => {
    el.classList.toggle("hidden", isPaused);
  });
}

function renderControllerVisibility() {
  const miniCtrl = document.getElementById("mini-player-controls");
  const fullCtrl = document.getElementById("full-video-controller");

  if (!currentVideoId || !controlsVisible || isFloating) {
    miniCtrl.classList.add("hidden");
    fullCtrl.classList.add("hidden");
    return;
  }

  miniCtrl.classList.add("hidden");
  fullCtrl.classList.remove("hidden");
}

function hideControlsNow() {
  controlsVisible = false;
  clearTimeout(overlayHideTimer);
  renderControllerVisibility();
}

function showControlsAndAutoHide(timeoutMs = 2600) {
  if (!currentVideoId || isFloating) return;
  controlsVisible = true;
  renderControllerVisibility();
  clearTimeout(overlayHideTimer);

  overlayHideTimer = setTimeout(() => {
    if (!isSeeking) {
      hideControlsNow();
    }
  }, timeoutMs);
}

function togglePlayPause() {
  const player = document.getElementById("main-video-player");
  if (!currentVideoId || !player.src) return;

  if (player.paused || player.ended) {
    ensureAutoplay(player);
  } else {
    player.pause();
  }
  syncPlayPauseIcons();
  showControlsAndAutoHide(2600);
}

function handlePlayPauseClick(e) {
  if (e) e.stopPropagation();
  if (isFloating) return;
  togglePlayPause();
}

function seekBySeconds(delta, e) {
  if (e) e.stopPropagation();
  if (isFloating) return;
  const player = document.getElementById("main-video-player");
  if (!player.src) return;
  const dur = Number.isFinite(player.duration) ? player.duration : Infinity;
  player.currentTime = Math.min(Math.max(0, player.currentTime + delta), dur);
  updateTimeAndProgress();
  ensureAutoplay(player);
  showControlsAndAutoHide();
}

function handleSeekInput(val, e) {
  if (e) e.stopPropagation();
  if (isFloating) return;
  const player = document.getElementById("main-video-player");
  if (!Number.isFinite(player.duration) || player.duration <= 0) return;
  player.currentTime = (Number(val) / 100) * player.duration;
  if (e && e.type === "input") {
    const curEl = document.getElementById("current-time-label");
    if (curEl) curEl.textContent = formatShortTime(player.currentTime);
  } else {
    updateTimeAndProgress();
  }
  showControlsAndAutoHide();
}

function cyclePlaybackSpeed(e) {
  if (e) e.stopPropagation();
  if (isFloating) return;
  const player = document.getElementById("main-video-player");
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  const nextSpeed = SPEEDS[speedIdx];
  player.playbackRate = nextSpeed;
  document.getElementById("speed-toggle-btn").textContent = `${nextSpeed}x`;
  showControlsAndAutoHide();
}

function updateMuteIcons(muted) {
  document.getElementById("icon-vol-on").classList.toggle("hidden", muted);
  document.getElementById("icon-vol-off").classList.toggle("hidden", !muted);
}

function toggleMute(e) {
  if (e) e.stopPropagation();
  if (isFloating) return;
  const player = document.getElementById("main-video-player");
  player.muted = !player.muted;
  updateMuteIcons(player.muted);
  showControlsAndAutoHide();
}

async function toggleFullscreen(e) {
  if (e) e.stopPropagation();
  const box = document.getElementById("player-box");
  if (isFloating) {
    returnMiniToTopVideo();
    return;
  }
  if (document.fullscreenElement === box) {
    if (document.exitFullscreen) {
      await document.exitFullscreen().catch(() => {});
    }
  } else {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    if (box && box.requestFullscreen) {
      await box.requestFullscreen().catch(() => {});
    }
  }
  showControlsAndAutoHide();
}

function playNextVideo(e) {
  if (e) e.stopPropagation();
  if (!videos.length) return;
  const idx = videos.findIndex(v => String(v.id) === String(currentVideoId));
  const nextVid = videos[(idx + 1) % videos.length];
  if (nextVid) {
    loadVideo(nextVid.id, true);
  }
}

function snapToNearestSide(left, top, boxW, boxH) {
  const pad = 12;
  const minTop = 64;
  const maxLeft = Math.max(pad, window.innerWidth - boxW - pad);
  const maxTop = Math.max(minTop, window.innerHeight - boxH - 16);

  const clampedTop = Math.min(Math.max(minTop, top), maxTop);
  const boxCenterX = left + boxW / 2;
  const screenCenterX = window.innerWidth / 2;
  const snappedLeft = boxCenterX < screenCenterX ? pad : maxLeft;

  return { left: snappedLeft, top: clampedTop };
}

function getDefaultRightAboveCenterPos(playerBox) {
  const w = playerBox.offsetWidth || 216;
  const h = playerBox.offsetHeight || 122;
  const rightLeft = Math.max(12, window.innerWidth - w - 12);

  const slightlyAboveCenterTop = window.innerHeight * 0.38 - h / 2;
  const minTop = 64;
  const maxTop = Math.max(minTop, window.innerHeight - h - 16);
  const clampedTop = Math.min(Math.max(minTop, slightlyAboveCenterTop), maxTop);

  return { left: rightLeft, top: clampedTop };
}

function enterFloatingMode() {
  const playerBox = document.getElementById("player-box");
  const dockNotice = document.getElementById("floating-dock-notice");
  const player = document.getElementById("main-video-player");

  if (isFloating || !currentVideoId) return;
  isFloating = true;
  hideControlsNow();
  playerBox.classList.add("is-floating");
  dockNotice.classList.remove("hidden");

  requestAnimationFrame(() => {
    const w = playerBox.offsetWidth || 216;
    const h = playerBox.offsetHeight || 122;
    const pos = playerBox.dataset.positioned
      ? snapToNearestSide(
          parseFloat(playerBox.style.left) || 0,
          parseFloat(playerBox.style.top) || 0,
          w,
          h
        )
      : getDefaultRightAboveCenterPos(playerBox);

    playerBox.style.left = `${pos.left}px`;
    playerBox.style.top = `${pos.top}px`;
  });

  ensureAutoplay(player);
}

function exitFloatingMode() {
  const playerBox = document.getElementById("player-box");
  const dockNotice = document.getElementById("floating-dock-notice");
  const player = document.getElementById("main-video-player");

  isFloating = false;
  manualMiniMode = false;
  playerBox.classList.remove("is-floating", "is-dragging");
  playerBox.style.left = "";
  playerBox.style.top = "";
  dockNotice.classList.add("hidden");
  hideControlsNow();
  ensureAutoplay(player);
}

function returnMiniToTopVideo() {
  ignoreNextScrollDock = true;
  exitFloatingMode();
  window.scrollTo({ top: 0, behavior: "smooth" });
  setTimeout(() => {
    ignoreNextScrollDock = false;
    showControlsAndAutoHide(2600);
  }, 550);
}

function toggleMiniModeManual(e) {
  if (e) e.stopPropagation();
  if (isFloating) {
    returnMiniToTopVideo();
  } else {
    manualMiniMode = true;
    enterFloatingMode();
  }
}

function handleScrollSmoothly() {
  if (scrollRafId) return;
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = null;
    if (!currentVideoId || ignoreNextScrollDock) return;
    const sentinel = document.getElementById("player-sentinel");
    const rect = sentinel.getBoundingClientRect();

    if (rect.bottom < 70) {
      if (!isFloating) {
        enterFloatingMode();
      }
    } else if (!manualMiniMode && isFloating) {
      exitFloatingMode();
    }
  });
}

function setupFloatingMiniPlayer() {
  const playerBox = document.getElementById("player-box");
  const seekBar = document.getElementById("seek-progress-bar");

  if (seekBar) {
    seekBar.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      isSeeking = true;
      clearTimeout(overlayHideTimer);
    });
    window.addEventListener("pointerup", () => {
      if (isSeeking) {
        isSeeking = false;
        showControlsAndAutoHide(2600);
      }
    });
  }

  window.addEventListener("scroll", handleScrollSmoothly, { passive: true });
  window.addEventListener("resize", () => {
    if (!isFloating) return;
    const pos = snapToNearestSide(
      parseFloat(playerBox.style.left) || 0,
      parseFloat(playerBox.style.top) || 0,
      playerBox.offsetWidth || 216,
      playerBox.offsetHeight || 122
    );
    playerBox.style.left = `${pos.left}px`;
    playerBox.style.top = `${pos.top}px`;
  }, { passive: true });

  document.addEventListener("fullscreenchange", () => {
    const player = document.getElementById("main-video-player");
    ensureAutoplay(player);
    showControlsAndAutoHide();
  });

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  function onDragStart(clientX, clientY) {
    if (!isFloating) return;
    dragging = true;
    moved = false;
    startX = clientX;
    startY = clientY;
    const rect = playerBox.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    playerBox.classList.add("is-dragging");
  }

  function onDragMove(clientX, clientY) {
    if (!dragging || !isFloating) return;
    const dx = clientX - startX;
    const dy = clientY - startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      moved = true;
    }
    const maxLeft = Math.max(12, window.innerWidth - playerBox.offsetWidth - 12);
    const maxTop = Math.max(64, window.innerHeight - playerBox.offsetHeight - 16);
    const nextLeft = Math.min(Math.max(12, origLeft + dx), maxLeft);
    const nextTop = Math.min(Math.max(64, origTop + dy), maxTop);

    playerBox.style.left = `${nextLeft}px`;
    playerBox.style.top = `${nextTop}px`;
    playerBox.dataset.positioned = "1";
  }

  function onDragEnd() {
    if (!dragging) return;
    dragging = false;
    playerBox.classList.remove("is-dragging");

    if (isFloating && playerBox.dataset.positioned) {
      const snapped = snapToNearestSide(
        parseFloat(playerBox.style.left) || 0,
        parseFloat(playerBox.style.top) || 0,
        playerBox.offsetWidth || 216,
        playerBox.offsetHeight || 122
      );
      playerBox.style.left = `${snapped.left}px`;
      playerBox.style.top = `${snapped.top}px`;
    }

    if (moved) {
      setTimeout(() => { moved = false; }, 70);
    }
  }

  playerBox.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    onDragStart(t.clientX, t.clientY);
  }, { passive: true });

  window.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    const t = e.touches[0];
    onDragMove(t.clientX, t.clientY);
  }, { passive: true });

  window.addEventListener("touchend", onDragEnd);

  playerBox.addEventListener("mousedown", (e) => {
    onDragStart(e.clientX, e.clientY);
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    onDragMove(e.clientX, e.clientY);
  });

  window.addEventListener("mouseup", onDragEnd);

  playerBox.addEventListener("click", (e) => {
    if (moved) {
      e.stopPropagation();
      return;
    }
    if (isFloating) {
      e.stopPropagation();
      returnMiniToTopVideo();
      return;
    }
    if (controlsVisible) {
      hideControlsNow();
    } else {
      showControlsAndAutoHide(2600);
    }
  }, true);
}

function scrollToPlayerTop(e) {
  if (e) e.stopPropagation();
  returnMiniToTopVideo();
}

function handleControllerBackdropClick(e) {
  if (e.target === e.currentTarget) {
    hideControlsNow();
  }
}

function injectIframeBanner(containerId, config) {
  return new Promise((resolve) => {
    const container = document.getElementById(containerId);
    if (!container || !config) return resolve();

    container.innerHTML = "";

    window.atOptions = {
      key: config.key,
      format: "iframe",
      height: config.height,
      width: config.width,
      params: {}
    };

    const adScript = document.createElement("script");
    adScript.type = "text/javascript";
    adScript.src = config.src;
    adScript.async = true;

    adScript.onload = () => setTimeout(resolve, 300);
    adScript.onerror = () => setTimeout(resolve, 300);

    container.appendChild(adScript);
  });
}

async function initAdsAfterVideo() {
  await injectIframeBanner("banner-320x50-slot", AD_CONFIG.banner320x50);
  await injectIframeBanner("banner-300x250-slot", AD_CONFIG.banner300x250);
  initSocialBarRandomly();
}

function initSocialBarRandomly() {
  const alreadyShownThisSession = sessionStorage.getItem("vs_social_bar_loaded");
  if (alreadyShownThisSession) return;

  const shouldLoad = Math.random() < 0.6;
  if (!shouldLoad) return;

  const randomDelay = Math.floor(Math.random() * 5000) + 3000;
  setTimeout(() => {
    const holder = document.getElementById("ad-scripts-container");
    if (!holder) return;

    const s = document.createElement("script");
    s.src = AD_CONFIG.socialBarSrc;
    s.setAttribute("data-cfasync", "false");
    s.async = true;
    holder.appendChild(s);

    sessionStorage.setItem("vs_social_bar_loaded", "1");
  }, randomDelay);
}

function handlePopunderOnVideoSwitch() {
  videoSwitchCount += 1;

  if (videoSwitchCount % AD_CONFIG.popunderEverySwitches === 0 && popunderLoadedCount < 2) {
    popunderLoadedCount += 1;
    const holder = document.getElementById("ad-scripts-container");
    if (!holder) return;

    const popScript = document.createElement("script");
    popScript.src = `${AD_CONFIG.popunderSrc}?v=${Date.now()}_${popunderLoadedCount}`;
    popScript.setAttribute("data-cfasync", "false");
    popScript.async = true;
    holder.appendChild(popScript);
  }
}

function createNativeBannerCard(index) {
  const wrapper = document.createElement("div");
  wrapper.className = "col-span-2 bg-[#141A27] border border-[#232C3D] rounded-lg p-2.5 flex flex-col items-center justify-center";

  const label = document.createElement("span");
  label.className = "w-full text-left text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold";
  label.textContent = "Sponsored";

  const adContainer = document.createElement("div");
  adContainer.id = `native-banner-slot-${index}`;
  adContainer.className = "w-full min-h-[70px] flex items-center justify-center";

  const script = document.createElement("script");
  script.async = true;
  script.setAttribute("data-cfasync", "false");
  script.src = AD_CONFIG.nativeBanner.src;

  wrapper.appendChild(label);
  wrapper.appendChild(adContainer);
  wrapper.appendChild(script);

  return wrapper;
}

function getVideoSource(vid) {
  return (vid && (vid.url || vid.videoUrl)) || "";
}

function updateShareUrlParam(id) {
  if (!id) return;
  const url = new URL(window.location.href);
  url.searchParams.set("v", id);
  window.history.replaceState({}, "", url.toString());
}

function shareCurrentVideo() {
  if (!currentVideoId) return;
  const vid = videos.find(v => String(v.id) === String(currentVideoId));
  const shareUrl = `${window.location.origin}${window.location.pathname}?v=${encodeURIComponent(currentVideoId)}`;

  if (navigator.share) {
    navigator.share({
      title: vid ? vid.title : "Watch Video",
      url: shareUrl
    }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(shareUrl).then(() => {
      showToast("Video share link copied!");
    }).catch(() => {
      showToast(shareUrl);
    });
  } else {
    showToast("Share link ready in address bar");
  }
}

function loadVideo(id, isUserSwitch = false) {
  const player = document.getElementById("main-video-player");
  const placeholder = document.getElementById("empty-player-placeholder");
  const detailsSec = document.getElementById("video-details-section");
  const actionsSec = document.getElementById("video-actions-section");
  const descSec = document.getElementById("video-desc-section");

  const vid = videos.find(v => String(v.id) === String(id)) || videos[0];
  const streamUrl = getVideoSource(vid);

  if (!vid || !streamUrl) {
    currentVideoId = null;
    player.pause();
    player.removeAttribute("src");
    player.load();
    player.classList.add("hidden");
    hideControlsNow();
    placeholder.innerHTML = `
      <p class="text-sm font-bold text-slate-200 mb-1">No Video Available</p>
      <p class="text-xs text-slate-400">Check <code class="text-[#F59E0B]">information.json</code> or Worker stream link.</p>
    `;
    placeholder.classList.remove("hidden");
    detailsSec.classList.add("hidden");
    actionsSec.classList.add("hidden");
    descSec.classList.add("hidden");
    renderRecommendations();
    return;
  }

  if (isUserSwitch) {
    handlePopunderOnVideoSwitch();
  }

  currentVideoId = vid.id;
  updateShareUrlParam(vid.id);

  player.classList.remove("hidden");
  placeholder.classList.add("hidden");
  detailsSec.classList.remove("hidden");
  actionsSec.classList.remove("hidden");
  descSec.classList.remove("hidden");
  hideControlsNow();

  player.poster = vid.thumbnail || DEFAULT_THUMB;
  player.src = streamUrl;
  player.playbackRate = SPEEDS[speedIdx];
  player.load();
  ensureAutoplay(player);
  syncPlayPauseIcons();
  updateTimeAndProgress();

  const titleText = vid.title || "Untitled Video";
  const creatorName = vid.creator || "My Channel";
  const thumbUrl = vid.thumbnail || DEFAULT_THUMB;

  document.getElementById("video-title").textContent = titleText;
  document.getElementById("overlay-video-title").textContent = titleText;
  document.getElementById("quality-label").textContent = vid.quality || "Auto";
  document.getElementById("player-views-label").textContent = vid.views || "0";
  document.getElementById("player-duration-label").textContent = vid.duration || "0:00";

  const catPill = document.getElementById("video-category-pill");
  catPill.textContent = vid.category || "All";
  catPill.dataset.cat = vid.category || "All";

  document.getElementById("video-quality-pill").textContent = vid.quality ? `${vid.quality} Videos` : "HD Videos";

  document.getElementById("channel-name").textContent = creatorName;
  document.getElementById("channel-avatar").src = thumbUrl;
  document.getElementById("desc-channel-avatar").src = thumbUrl;
  document.getElementById("desc-creator-name").textContent = creatorName;
  document.getElementById("video-date").textContent = vid.date || "";
  document.getElementById("video-views-inline").textContent = `${vid.views || "0"} views${vid.subs ? ` • ${vid.subs}` : ""}`;
  document.getElementById("video-description").textContent = vid.description || "No description available.";
  document.getElementById("comment-badge-count").textContent = vid.comments || "11";

  const tagsContainer = document.getElementById("video-hashtags");
  tagsContainer.innerHTML = (vid.hashtags || [])
    .map(tag => `<span class="vs-pill">${String(tag).replace(/^#/, "")}</span>`)
    .join("");

  updateInteractionUI();
  renderRecommendations();
  if (isUserSwitch) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

const mainVideoEl = document.getElementById("main-video-player");
mainVideoEl.addEventListener("loadedmetadata", updateTimeAndProgress);
mainVideoEl.addEventListener("timeupdate", updateTimeAndProgress);
mainVideoEl.addEventListener("play", syncPlayPauseIcons);
mainVideoEl.addEventListener("pause", syncPlayPauseIcons);
mainVideoEl.addEventListener("ended", () => playNextVideo(null));
mainVideoEl.addEventListener("waiting", () => {
  document.getElementById("video-buffering").classList.remove("hidden");
});
mainVideoEl.addEventListener("canplay", () => {
  document.getElementById("video-buffering").classList.add("hidden");
  if (mainVideoEl.paused && currentVideoId) {
    ensureAutoplay(mainVideoEl);
  }
});
mainVideoEl.addEventListener("playing", () => {
  document.getElementById("video-buffering").classList.add("hidden");
  syncPlayPauseIcons();
});
mainVideoEl.addEventListener("error", () => {
  document.getElementById("video-buffering").classList.add("hidden");
  showToast("Video link could not play");
});

function updateInteractionUI() {
  const vid = videos.find(v => String(v.id) === String(currentVideoId));
  if (!vid) return;

  const isLiked = !!userState.likes[vid.id];
  const isDisliked = !!userState.dislikes[vid.id];
  const isFav = !!userState.favorites[vid.id];
  const isSub = !!userState.subscriptions[vid.creator];

  const baseLikes = Number(vid.likes) || 0;
  const baseDislikes = Number(vid.dislikes) || 0;

  document.getElementById("like-count").textContent = (baseLikes + (isLiked ? 1 : 0)).toLocaleString();
  document.getElementById("dislike-count").textContent = (baseDislikes + (isDisliked ? 1 : 0)).toLocaleString();

  const likeIcon = document.getElementById("like-icon");
  likeIcon.classList.toggle("fill-[#F59E0B]", isLiked);
  likeIcon.classList.toggle("fill-slate-300", !isLiked);

  const dislikeIcon = document.getElementById("dislike-icon");
  dislikeIcon.classList.toggle("fill-[#F59E0B]", isDisliked);
  dislikeIcon.classList.toggle("fill-slate-300", !isDisliked);

  const favIcon = document.getElementById("fav-icon");
  favIcon.classList.toggle("fill-[#F59E0B]", isFav);
  favIcon.classList.toggle("fill-slate-300", !isFav);

  const subBtn = document.getElementById("subscribe-btn");
  if (isSub) {
    subBtn.textContent = "Subscribed";
    subBtn.className = "bg-[#253044] text-slate-200 text-xs font-bold px-2.5 py-1.5 transition";
  } else {
    subBtn.textContent = "Subscribe";
    subBtn.className = "bg-[#F59E0B] hover:bg-[#D97706] text-black text-xs font-bold px-2.5 py-1.5 transition";
  }
}

function toggleLike() {
  if (!currentVideoId) return;
  userState.likes[currentVideoId] = !userState.likes[currentVideoId];
  if (userState.likes[currentVideoId]) userState.dislikes[currentVideoId] = false;
  saveUserState();
  updateInteractionUI();
}

function toggleDislike() {
  if (!currentVideoId) return;
  userState.dislikes[currentVideoId] = !userState.dislikes[currentVideoId];
  if (userState.dislikes[currentVideoId]) userState.likes[currentVideoId] = false;
  saveUserState();
  updateInteractionUI();
}

function toggleFavorite() {
  if (!currentVideoId) return;
  userState.favorites[currentVideoId] = !userState.favorites[currentVideoId];
  saveUserState();
  updateInteractionUI();
  renderRecommendations();
  showToast(userState.favorites[currentVideoId] ? "Added to Favorites" : "Removed from Favorites");
}

function toggleSubscribe() {
  const vid = videos.find(v => String(v.id) === String(currentVideoId));
  if (!vid) return;
  userState.subscriptions[vid.creator] = !userState.subscriptions[vid.creator];
  saveUserState();
  updateInteractionUI();
  showToast(userState.subscriptions[vid.creator] ? `Subscribed to ${vid.creator}` : "Unsubscribed");
}

function toggleDescription() {
  const panel = document.getElementById("video-desc-panel");
  const arrow = document.getElementById("desc-toggle-arrow");
  const isHidden = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !isHidden);
  arrow.textContent = isHidden ? "▴" : "▾";
}

function renderRecommendations() {
  const list = document.getElementById("recommendations-list");
  const filtered = videos.filter(v => {
    const matchesCat = activeCategory === "All" || activeCategory === "Live" || v.category === activeCategory;
    const matchesFeed =
      activeFeedFilter === "all" ||
      (activeFeedFilter === "favorites" && userState.favorites[v.id]);
    const matchesSearch =
      !searchQuery ||
      (v.title || "").toLowerCase().includes(searchQuery) ||
      (v.creator || "").toLowerCase().includes(searchQuery) ||
      (v.hashtags || []).some(t => String(t).toLowerCase().includes(searchQuery));
    return matchesCat && matchesFeed && matchesSearch;
  });

  document.getElementById("queue-count").textContent = `${filtered.length} Video${filtered.length === 1 ? "" : "s"}`;

  if (filtered.length === 0) {
    list.innerHTML = `<div class="col-span-2 text-center py-8 text-xs text-slate-400 bg-[#141A27] rounded-lg border border-[#232C3D]">No videos found.</div>`;
    return;
  }

  list.innerHTML = "";
  let nativeCount = 0;

  filtered.forEach((v, idx) => {
    const isPlaying = String(v.id) === String(currentVideoId);
    const article = document.createElement("article");
    article.onclick = () => loadVideo(v.id, true);
    article.className = `flex flex-col bg-[#141A27] p-2 rounded-lg border ${isPlaying ? "border-[#F59E0B]" : "border-[#232C3D]"} hover:border-[#F59E0B]/70 transition cursor-pointer`;

    article.innerHTML = `
      <div class="relative w-full aspect-video rounded overflow-hidden bg-slate-900 mb-2">
        <img alt="${v.title}" class="w-full h-full object-cover" src="${v.thumbnail || DEFAULT_THUMB}" />
        ${isPlaying ? '<span class="absolute top-1 left-1 bg-[#F59E0B] text-black font-bold text-[9px] px-1.5 py-0.5 rounded">PLAYING</span>' : '<span class="absolute top-1 left-1 bg-black/75 text-white font-bold text-[9px] px-1 rounded">HD</span>'}
        <span class="absolute bottom-1 right-1 bg-black/80 text-white text-[10px] font-mono px-1 rounded">${v.duration || "0:00"}</span>
      </div>
      <div class="flex flex-col justify-between min-w-0 flex-1">
        <div>
          <h3 class="text-xs font-bold text-white leading-tight line-clamp-2">${v.title}</h3>
          <p class="text-[11px] text-slate-400 mt-1 truncate">${v.creator || "My Channel"}</p>
        </div>
        <span class="text-[10px] text-slate-500 mt-1.5 truncate">${v.views || "0"} views • ${v.date || ""}</span>
      </div>
    `;

    list.appendChild(article);

    if ((idx + 1) % AD_CONFIG.nativeBanner.everyVideos === 0) {
      nativeCount += 1;
      list.appendChild(createNativeBannerCard(nativeCount));
    }
  });
}

function filterByCategory(cat) {
  activeCategory = cat;
  document.querySelectorAll(".cat-chip").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.cat === cat);
  });
  renderRecommendations();
}

function toggleCategoryDrawer() {
  const nav = document.getElementById("category-nav");
  nav.classList.toggle("hidden");
}

function setFeedFilter(filter) {
  activeFeedFilter = filter;
  document.querySelectorAll(".feed-pill").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.feed === filter);
  });
  renderRecommendations();
}

function toggleSearch() {
  const bar = document.getElementById("search-bar-wrapper");
  bar.classList.toggle("hidden");
  if (!bar.classList.contains("hidden")) {
    document.getElementById("search-input").focus();
  }
}

function handleSearch(val) {
  searchQuery = val.trim().toLowerCase();
  renderRecommendations();
}

function clearSearch() {
  document.getElementById("search-input").value = "";
  searchQuery = "";
  document.getElementById("search-bar-wrapper").classList.add("hidden");
  renderRecommendations();
}

function resetFilters() {
  filterByCategory("All");
  setFeedFilter("all");
  clearSearch();
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => toast.classList.add("hidden"), 2400);
}

async function fetchFromWorker() {
  const res = await fetch(WORKER_URL, {
    method: "GET",
    headers: {
      "X-Custom-Token": SECRET_TOKEN
    }
  });
  if (!res.ok) throw new Error("Worker HTTP " + res.status);
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function fetchFromInfoJson() {
  try {
    const res = await fetch(INFO_JSON_URL, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

// ==========================================
// MERGE: information.json METADATA + WORKER STREAM URL
// ==========================================
async function loadVideoCatalog() {
  const [workerList, infoList] = await Promise.all([
    fetchFromWorker().catch(err => {
      console.error("Worker fetch failed:", err);
      return [];
    }),
    fetchFromInfoJson()
  ]);

  if (infoList.length > 0) {
    return infoList.map((infoItem, index) => {
      const matchedWorker = workerList.find(
        w =>
          (w.id && infoItem.id && String(w.id) === String(infoItem.id)) ||
          (w.title && infoItem.title && w.title.trim().toLowerCase() === infoItem.title.trim().toLowerCase())
      ) || workerList[index] || {};

      return {
        ...matchedWorker,
        ...infoItem,
        id: infoItem.id || matchedWorker.id || `vid-${index + 1}`,
        url: infoItem.url || infoItem.videoUrl || matchedWorker.url || matchedWorker.videoUrl || "",
        title: infoItem.title || matchedWorker.title || `Video ${index + 1}`,
        thumbnail: infoItem.thumbnail || matchedWorker.thumbnail || DEFAULT_THUMB
      };
    });
  }

  return workerList.map((wItem, index) => ({
    ...wItem,
    id: wItem.id || `vid-${index + 1}`,
    url: wItem.url || wItem.videoUrl || ""
  }));
}

// ==========================================
// PRIORITY INIT: LOAD VIDEO FIRST, ADS AFTER
// ==========================================
async function initVideos() {
  setupFloatingMiniPlayer();

  try {
    videos = await loadVideoCatalog();
  } catch (err) {
    console.error("Failed to load video data:", err);
    videos = [];
    showToast("Could not load videos");
  }

  const params = new URLSearchParams(window.location.search);
  const sharedId = params.get("v");
  const initialId = sharedId || (videos.length > 0 ? videos[0].id : null);

  loadVideo(initialId, false);

  setTimeout(() => {
    initAdsAfterVideo();
  }, 600);
}

initVideos();

// স্ক্রিন ওরিয়েন্টেশন লক করার ফাংশন
function lockScreen(mode) {
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock(mode).catch(() => {});
  }
}

// ১. পেজের যেকোনো জায়গায় ক্লিক করলে ফুলস্ক্রিন হবে কিন্তু রোটেট হবে না (Portrait থাকবে)
document.addEventListener("click", function (e) {
  if (e.target.closest("#player-box")) return;
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => {
      lockScreen("portrait");
    }).catch(() => {});
  }
});

// ২. শুধুমাত্র ভিডিও প্লেয়ার বক্স ফুলস্ক্রিন হলে রোটেট (Landscape) হবে, বের হলে আবার Portrait হবে
document.addEventListener("fullscreenchange", function () {
  const fsElement = document.fullscreenElement;
  if (fsElement && fsElement.id === "player-box") {
    lockScreen("landscape");
  } else {
    lockScreen("portrait");
  }
});
// স্ক্রিন সবসময় লম্বালম্বি (Portrait) লক রাখার ফাংশন
function forcePortraitLock() {
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock("portrait").catch(() => {});
  }
}

// ১. পেজের যেকোনো জায়গায় ক্লিক করলে ফুলস্ক্রিন হবে এবং লম্বালম্বি (Portrait) লক থাকবে
document.addEventListener("click", function () {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen()
      .then(forcePortraitLock)
      .catch(() => {});
  } else {
    forcePortraitLock();
  }
});

// ২. ভিডিও বা পেজ যেটাই ফুলস্ক্রিন হোক বা বের হোক, স্ক্রিন কখনোই ঘুরবে না
document.addEventListener("fullscreenchange", forcePortraitLock);
window.addEventListener("orientationchange", forcePortraitLock);

