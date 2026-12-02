import * as pdfjsLib from
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs";

const viewer = document.getElementById("pdfViewer");
const pageInput = document.getElementById("pageNumber");
const totalPagesLabel = document.getElementById("totalPages");
const statusLabel = document.getElementById("status");
const loadingIndicator = document.getElementById("loadingIndicator");
const speedInput = document.getElementById("scrollSpeed");
const speedValue = document.getElementById("speedValue");

let pdfDocument = null;
let currentPage = 1;
let scrollSpeed = Number(speedInput.value);
let animationFrame = null;
let lastFrameTime = 0;
let pageObserver = null;
let renderObserver = null;
const pageWrappers = new Map();
const renderingPages = new Set();

const LAST_PAGE_KEY = "hafiziQuranLastPage";

function setStatus(message) {
  statusLabel.textContent = message;
  loadingIndicator.textContent = message;
}

function showReaderMessage(message) {
  viewer.innerHTML = `
    <div class="reader-message">
      <div class="message-symbol">۞</div>
      <p>${message}</p>
    </div>`;
}

async function loadQuran() {
  setStatus("Loading Quran…");

  try {
    // The PDF must be named quran.pdf and sit beside index.html.
    const response = await fetch("./quran.pdf", { cache: "no-store" });

    if (!response.ok) {
      throw new Error(
        `Could not find quran.pdf (HTTP ${response.status}).`
      );
    }

    const pdfData = await response.arrayBuffer();

    pdfDocument = await pdfjsLib.getDocument({
      data: new Uint8Array(pdfData)
    }).promise;

    totalPagesLabel.textContent = pdfDocument.numPages;
    pageInput.max = pdfDocument.numPages;

    await buildPagePlaceholders();

    const savedPage = Number(localStorage.getItem(LAST_PAGE_KEY) || 1);
    const startPage = Math.min(
      Math.max(Number.isFinite(savedPage) ? savedPage : 1, 1),
      pdfDocument.numPages
    );

    await goToPage(startPage, false);
    setStatus(`Quran ready · ${pdfDocument.numPages} pages`);
  } catch (error) {
    console.error("Quran PDF loading error:", error);
    pdfDocument = null;
    loadingIndicator.textContent = "PDF not loaded";
    showReaderMessage(
      "Unable to load quran.pdf. Check that the PDF is in the same folder as index.html and that you are using Live Server."
    );
    statusLabel.textContent = error.message;
  }
}

async function buildPagePlaceholders() {
  viewer.innerHTML = "";
  pageWrappers.clear();
  renderingPages.clear();

  if (renderObserver) renderObserver.disconnect();
  if (pageObserver) pageObserver.disconnect();

  renderObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        renderPage(Number(entry.target.dataset.page));
      }
    }
  }, {
    root: viewer,
    rootMargin: "900px 0px"
  });

  pageObserver = new IntersectionObserver((entries) => {
    const visible = entries
      .filter(entry => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

    if (!visible) return;

    const page = Number(visible.target.dataset.page);
    currentPage = page;
    pageInput.value = page;
    localStorage.setItem(LAST_PAGE_KEY, String(page));
    updateNavigationButtons();
  }, {
    root: viewer,
    threshold: [0.2, 0.45, 0.7]
  });

  for (let number = 1; number <= pdfDocument.numPages; number++) {
    const page = await pdfDocument.getPage(number);
    const baseViewport = page.getViewport({ scale: 1 });

    const wrapper = document.createElement("div");
    wrapper.className = "pdf-page";
    wrapper.dataset.page = String(number);
    wrapper.style.aspectRatio = `${baseViewport.width} / ${baseViewport.height}`;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", `Quran page ${number}`);
    wrapper.appendChild(canvas);

    viewer.appendChild(wrapper);
    pageWrappers.set(number, wrapper);

    renderObserver.observe(wrapper);
    pageObserver.observe(wrapper);
  }
}

async function renderPage(pageNumber) {
  if (!pdfDocument || renderingPages.has(pageNumber)) return;

  const wrapper = pageWrappers.get(pageNumber);
  if (!wrapper || wrapper.dataset.rendered === "true") return;

  renderingPages.add(pageNumber);

  try {
    const page = await pdfDocument.getPage(pageNumber);
    const canvas = wrapper.querySelector("canvas");
    const context = canvas.getContext("2d", { alpha: false });

    const baseViewport = page.getViewport({ scale: 1 });
    const availableWidth = Math.max(200, wrapper.clientWidth);
    const cssScale = availableWidth / baseViewport.width;
    const viewport = page.getViewport({ scale: cssScale });

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewport.width * pixelRatio);
    canvas.height = Math.floor(viewport.height * pixelRatio);
    canvas.style.width = "100%";
    canvas.style.height = "auto";

    await page.render({
      canvasContext: context,
      viewport,
      transform: pixelRatio === 1
        ? null
        : [pixelRatio, 0, 0, pixelRatio, 0, 0]
    }).promise;

    wrapper.dataset.rendered = "true";
  } catch (error) {
    console.error(`Could not render page ${pageNumber}:`, error);
  } finally {
    renderingPages.delete(pageNumber);
  }
}

async function goToPage(page, smooth = true) {
  if (!pdfDocument) return;

  const targetPage = Math.min(
    Math.max(Math.floor(Number(page) || 1), 1),
    pdfDocument.numPages
  );

  const wrapper = pageWrappers.get(targetPage);
  if (!wrapper) return;

  await renderPage(targetPage);
  currentPage = targetPage;
  pageInput.value = targetPage;
  localStorage.setItem(LAST_PAGE_KEY, String(targetPage));
  wrapper.scrollIntoView({
    behavior: smooth ? "smooth" : "auto",
    block: "start"
  });
  updateNavigationButtons();
}

function updateNavigationButtons() {
  document.getElementById("previousPage").disabled =
    !pdfDocument || currentPage <= 1;

  document.getElementById("nextPage").disabled =
    !pdfDocument || currentPage >= pdfDocument.numPages;
}

document.getElementById("previousPage").addEventListener("click", () => {
  goToPage(currentPage - 1);
});

document.getElementById("nextPage").addEventListener("click", () => {
  goToPage(currentPage + 1);
});

pageInput.addEventListener("change", () => {
  goToPage(pageInput.value);
});

function startAutoScroll() {
  if (!pdfDocument) {
    setStatus("Quran PDF is not loaded yet.");
    return;
  }
  if (animationFrame !== null) return;

  lastFrameTime = 0;
  setStatus("Auto scrolling…");
  animationFrame = requestAnimationFrame(scrollStep);
}

function scrollStep(timestamp) {
  if (animationFrame === null) return;

  if (!lastFrameTime) lastFrameTime = timestamp;
  const elapsedSeconds = (timestamp - lastFrameTime) / 1000;
  lastFrameTime = timestamp;

  viewer.scrollTop += scrollSpeed * elapsedSeconds;

  const atBottom =
    viewer.scrollTop + viewer.clientHeight >= viewer.scrollHeight - 2;

  if (atBottom) {
    stopAutoScroll("End of Quran reached.");
    return;
  }

  animationFrame = requestAnimationFrame(scrollStep);
}

function pauseAutoScroll() {
  if (animationFrame !== null) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
  setStatus("Auto scroll paused");
}

function stopAutoScroll(message = "Auto scroll stopped") {
  if (animationFrame !== null) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
  lastFrameTime = 0;
  setStatus(message);
}

document.getElementById("startScroll").addEventListener("click", startAutoScroll);
document.getElementById("pauseScroll").addEventListener("click", pauseAutoScroll);
document.getElementById("stopScroll").addEventListener("click", () => stopAutoScroll());

speedInput.addEventListener("input", () => {
  scrollSpeed = Number(speedInput.value);
  speedValue.textContent = String(scrollSpeed);
});

document.getElementById("continueReading").addEventListener("click", () => {
  const savedPage = Number(localStorage.getItem(LAST_PAGE_KEY) || 1);
  goToPage(savedPage);
});

// Re-render already visible pages when the viewport width changes.
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    for (const [number, wrapper] of pageWrappers) {
      if (wrapper.dataset.rendered === "true") {
        wrapper.dataset.rendered = "false";
        const canvas = wrapper.querySelector("canvas");
        canvas.width = 0;
        canvas.height = 0;
        renderObserver.observe(wrapper);
      }
    }
  }, 250);
});

loadQuran();
