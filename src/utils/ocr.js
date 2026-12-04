import { createWorker } from 'tesseract.js';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function detectSkewAngle(canvas) {
  // Downsample to ~320px wide for fast projection-profile deskew
  const targetW = 320;
  const scale = Math.min(1, targetW / canvas.width);
  const w = Math.max(40, Math.round(canvas.width * scale));
  const h = Math.max(40, Math.round(canvas.height * scale));

  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const sctx = small.getContext('2d');
  sctx.drawImage(canvas, 0, 0, w, h);

  const imgData = sctx.getImageData(0, 0, w, h).data;
  // Build binary foreground mask (dark pixels = 1, light = 0) using mean luminance
  let sum = 0;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const idx = i * 4;
    const g = (0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]) | 0;
    gray[i] = g;
    sum += g;
  }
  const threshold = (sum / (w * h)) * 0.85;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    mask[i] = gray[i] < threshold ? 1 : 0;
  }

  const scoreAngle = (deg) => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = w / 2;
    const cy = h / 2;
    const rowCounts = new Int32Array(h);

    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        if (!mask[y * w + x]) continue;
        const ry = Math.round(-(x - cx) * sin + (y - cy) * cos + cy);
        if (ry >= 0 && ry < h) {
          rowCounts[ry] += 1;
        }
      }
    }

    // Maximize sum of squared row densities (sharper horizontal text lines)
    let varianceScore = 0;
    for (let r = 0; r < h; r += 1) {
      varianceScore += rowCounts[r] * rowCounts[r];
    }
    return varianceScore;
  };

  let bestAngle = 0;
  let bestScore = -1;

  // Coarse search: -25 to +25 degrees in 2.5-degree steps
  for (let deg = -25; deg <= 25; deg += 2.5) {
    const score = scoreAngle(deg);
    if (score > bestScore) {
      bestScore = score;
      bestAngle = deg;
    }
  }

  // Fine search: +/- 2.5 degrees in 0.5-degree steps
  const coarseBest = bestAngle;
  for (let deg = coarseBest - 2.5; deg <= coarseBest + 2.5; deg += 0.5) {
    const score = scoreAngle(deg);
    if (score > bestScore) {
      bestScore = score;
      bestAngle = deg;
    }
  }

  return bestAngle;
}

function rotateCanvas(sourceCanvas, angleDeg) {
  if (Math.abs(angleDeg) < 0.75) {
    return sourceCanvas;
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const newW = Math.round(sourceCanvas.width * cos + sourceCanvas.height * sin);
  const newH = Math.round(sourceCanvas.width * sin + sourceCanvas.height * cos);

  const rotated = document.createElement('canvas');
  rotated.width = newW;
  rotated.height = newH;
  const rctx = rotated.getContext('2d');
  rctx.fillStyle = '#ffffff';
  rctx.fillRect(0, 0, newW, newH);
  rctx.translate(newW / 2, newH / 2);
  rctx.rotate(-rad);
  rctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);
  return rotated;
}

async function preprocessImageForOcr(imageSource) {
  if (!(imageSource instanceof Blob)) {
    return imageSource;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(imageSource);
    const img = new Image();

    img.onload = async () => {
      try {
        // Upscale smaller images so text has enough pixels per character
        const minTargetWidth = 1800;
        const maxTargetWidth = 2600;
        let scale = 1;
        if (img.width < minTargetWidth) {
          scale = Math.min(3, minTargetWidth / img.width);
        } else if (img.width > maxTargetWidth) {
          scale = maxTargetWidth / img.width;
        }

        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Keep an unrotated PNG copy as a safe fallback (important for formats Tesseract can't decode directly, like AVIF)
        const unrotatedPng = await new Promise((res) => {
          canvas.toBlob((b) => res(b || null), 'image/png');
        });

        // Deskew tilted photos before contrast enhancement
        const skewAngle = detectSkewAngle(canvas);
        const deskewed = rotateCanvas(canvas, skewAngle);
        const dctx = deskewed.getContext('2d');

        // Grayscale + contrast boost
        const imageData = dctx.getImageData(0, 0, deskewed.width, deskewed.height);
        const data = imageData.data;
        const contrast = 1.4;

        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          let adjusted = (gray - 128) * contrast + 128;
          adjusted = adjusted < 0 ? 0 : adjusted > 255 ? 255 : adjusted;
          data[i] = adjusted;
          data[i + 1] = adjusted;
          data[i + 2] = adjusted;
        }

        dctx.putImageData(imageData, 0, 0);

        deskewed.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            resolve({
              primary: blob || unrotatedPng || imageSource,
              fallback: unrotatedPng,
            });
          },
          'image/png'
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(imageSource);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ primary: imageSource, fallback: null });
    };

    img.src = url;
  });
}

async function recognizeWithTesseract(imageSource, onProgress) {
  onProgress?.({ stage: 'Preparing & deskewing image', progress: 5 });
  const prepared = await preprocessImageForOcr(imageSource);
  const primaryImage = prepared?.primary || prepared;
  const fallbackImage = prepared?.fallback || null;

  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (!onProgress) return;
      if (message.status === 'recognizing text') {
        const pct = Math.round((message.progress || 0) * 100);
        onProgress({
          stage: 'Recognizing text',
          progress: pct,
        });
      } else if (message.status) {
        onProgress({
          stage: message.status.charAt(0).toUpperCase() + message.status.slice(1),
          progress: Math.round((message.progress || 0) * 20),
        });
      }
    },
  });

  try {
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });
    const {
      data: { text, confidence },
    } = await worker.recognize(primaryImage);

    // If deskewed confidence is low, also try the unrotated PNG fallback and pick the better result
    if (confidence < 60 && fallbackImage) {
      try {
        const fallback = await worker.recognize(fallbackImage);
        if ((fallback.data.confidence || 0) > (confidence || 0)) {
          return (fallback.data.text || '').trim();
        }
      } catch {
        // Keep primary result if fallback fails
      }
    }

    return (text || '').trim();
  } finally {
    await worker.terminate();
  }
}

function extractLinesFromTextContent(textContent) {
  const items = textContent?.items || [];
  if (items.length === 0) return '';

  const lines = [];
  let currentLine = '';
  let lastY = null;

  for (const item of items) {
    const str = item.str || '';
    const y = item.transform ? Math.round(item.transform[5]) : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = str;
    } else {
      currentLine +=
        (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') +
        str;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = '';
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join('\n').trim();
}

async function renderPdfPageToBlob(page, scale = 2.0) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  await page.render({ canvasContext: context, viewport }).promise;

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to render PDF page to image'));
      }
    }, 'image/png');
  });
}

async function processPdf(file, onProgress) {
  onProgress?.({ stage: 'Loading PDF', progress: 10 });
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  let combinedText = '';
  let previewBlob = null;
  const pageBlobs = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    onProgress?.({
      stage: `Reading PDF page ${pageNum} of ${pdf.numPages}`,
      progress: Math.round((pageNum / pdf.numPages) * 30),
    });

    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageText = extractLinesFromTextContent(textContent);
    if (pageText) {
      combinedText += (combinedText ? '\n' : '') + pageText;
    }

    const blob = await renderPdfPageToBlob(page, 2.0);
    if (pageNum === 1) {
      previewBlob = blob;
    }
    pageBlobs.push(blob);
  }

  if (combinedText.trim().length >= 15) {
    onProgress?.({ stage: 'Extracted PDF text', progress: 100 });
    return {
      text: combinedText.trim(),
      previewBlob,
    };
  }

  const ocrTexts = [];
  for (let i = 0; i < pageBlobs.length; i += 1) {
    const pageText = await recognizeWithTesseract(pageBlobs[i], (info) => {
      const base = Math.round((i / pageBlobs.length) * 100);
      const span = Math.round((info.progress || 0) / pageBlobs.length);
      onProgress?.({
        stage: `OCR on PDF page ${i + 1}/${pageBlobs.length}: ${info.stage}`,
        progress: Math.min(99, base + span),
      });
    });
    if (pageText) {
      ocrTexts.push(pageText);
    }
  }

  onProgress?.({ stage: 'Completed', progress: 100 });
  return {
    text: ocrTexts.join('\n').trim(),
    previewBlob,
  };
}

export async function scanDocument(file, onProgress) {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    return processPdf(file, onProgress);
  }

  const text = await recognizeWithTesseract(file, onProgress);
  onProgress?.({ stage: 'Completed', progress: 100 });
  return {
    text,
    previewBlob: null,
  };
}
