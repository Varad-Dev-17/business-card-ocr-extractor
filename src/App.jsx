import { useEffect, useRef, useState } from 'react';
import DocumentDetails from './components/DocumentDetails';
import {
  buildDocumentJson,
  deleteDocument,
  getAllDocuments,
  saveDocument,
} from './utils/db';
import { extractContactInfo } from './utils/extractor';
import { scanDocument } from './utils/ocr';

const ACCEPTED_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'application/pdf',
];
const ACCEPTED_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.pdf'];

function isSupportedFile(file) {
  const name = (file.name || '').toLowerCase();
  return ACCEPTED_TYPES.includes(file.type) || ACCEPTED_EXTS.some((ext) => name.endsWith(ext));
}

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `doc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [scanQueue, setScanQueue] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);
  const nextSeqRef = useRef(1);

  useEffect(() => {
    let active = true;
    getAllDocuments()
      .then((items) => {
        if (!active) return;
        setDocuments(items);
        const maxSeq = items.reduce((max, item) => Math.max(max, item.seq || 0), 0);
        nextSeqRef.current = maxSeq + 1;
      })
      .catch((err) => {
        console.error('Failed to load records from IndexedDB:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  const processFiles = async (fileList) => {
    setUploadError(null);
    const allFiles = Array.from(fileList || []);
    const validFiles = allFiles.filter(isSupportedFile);
    const invalidCount = allFiles.length - validFiles.length;

    if (invalidCount > 0) {
      setUploadError(
        `${invalidCount} unsupported file(s) skipped. Allowed: JPG, JPEG, PNG, WEBP, AVIF, PDF.`
      );
    }

    if (validFiles.length === 0) return;

    const queueEntries = validFiles.map((file) => ({
      queueId: generateId(),
      file,
      fileName: file.name,
      stage: 'Queued',
      progress: 0,
    }));

    setScanQueue((prev) => [...prev, ...queueEntries]);

    for (const entry of queueEntries) {
      const seq = nextSeqRef.current;
      nextSeqRef.current += 1;

      try {
        const { text, previewBlob } = await scanDocument(entry.file, (progressInfo) => {
          setScanQueue((prev) =>
            prev.map((q) =>
              q.queueId === entry.queueId
                ? { ...q, stage: progressInfo.stage, progress: progressInfo.progress }
                : q
            )
          );
        });

        const hasText = Boolean(text && text.trim().length > 0);
        const contact = extractContactInfo(text);
        const status = hasText ? 'completed' : 'failed';

        const record = {
          id: generateId(),
          seq,
          createdAt: Date.now(),
          fileName: entry.file.name,
          fileType: entry.file.type || 'application/octet-stream',
          fileSize: entry.file.size,
          fileBlob: entry.file,
          previewBlob: previewBlob || null,
          scanDate: getTodayIsoDate(),
          status,
          error: hasText ? null : 'No readable text detected during OCR.',
          contact,
          rawExtractedText: text || null,
        };

        await saveDocument(record);
        setDocuments((prev) => [...prev, record]);
      } catch (err) {
        const failedRecord = {
          id: generateId(),
          seq,
          createdAt: Date.now(),
          fileName: entry.file.name,
          fileType: entry.file.type || 'application/octet-stream',
          fileSize: entry.file.size,
          fileBlob: entry.file,
          previewBlob: null,
          scanDate: getTodayIsoDate(),
          status: 'failed',
          error:
            typeof err === 'string'
              ? err
              : err?.message || 'OCR scanning failed.',
          contact: extractContactInfo(''),
          rawExtractedText: null,
        };

        await saveDocument(failedRecord);
        setDocuments((prev) => [...prev, failedRecord]);
      } finally {
        setScanQueue((prev) => prev.filter((q) => q.queueId !== entry.queueId));
      }
    }
  };

  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleSaveRecord = async (updatedRecord) => {
    await saveDocument(updatedRecord);
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === updatedRecord.id ? updatedRecord : doc))
    );
  };

  const handleDeleteRecord = async (id) => {
    await deleteDocument(id);
    setDocuments((prev) => prev.filter((doc) => doc.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
    }
  };

  const handleExportAllJson = () => {
    const payload = documents.map(buildDocumentJson);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `business_cards_export_${getTodayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalCount = documents.length;
  const successCount = documents.filter((d) => d.status === 'completed').length;
  const failedCount = documents.filter((d) => d.status === 'failed').length;
  const selectedDocument = documents.find((d) => d.id === selectedId) || null;

  return (
    <div className="app-container">
      <header className="app-header">
        <div>
          <h1>Business Card OCR &amp; Extractor</h1>
          <p className="subtitle">
            Upload business card images or PDFs to scan with Tesseract.js, extract contact details, and store JSON records locally.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleExportAllJson}
          disabled={documents.length === 0}
        >
          Export All ({documents.length})
        </button>
      </header>

      <section className="stats-bar" aria-label="Scan Statistics">
        <div className="stat-box">
          <span className="stat-label">Total Scanned</span>
          <strong className="stat-value">{totalCount}</strong>
        </div>
        <div className="stat-box">
          <span className="stat-label">Successful</span>
          <strong className="stat-value stat-success">{successCount}</strong>
        </div>
        <div className="stat-box">
          <span className="stat-label">Failed</span>
          <strong className="stat-value stat-failed">{failedCount}</strong>
        </div>
      </section>

      <section
        className={`upload-zone ${isDragging ? 'upload-zone-active' : ''}`}
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.avif,.pdf,image/jpeg,image/png,image/webp,image/avif,application/pdf"
          onChange={handleFileInputChange}
          className="hidden-input"
          aria-label="Upload business card files"
        />
        <p className="upload-title">
          Drag and drop business card images or PDFs here, or{' '}
          <button
            type="button"
            className="link-button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            browse files
          </button>
        </p>
        <p className="upload-hint">
          Supported formats: JPG, JPEG, PNG, WEBP, AVIF, PDF (multiple files supported)
        </p>
        {uploadError && <p className="upload-error">{uploadError}</p>}
      </section>

      {scanQueue.length > 0 && (
        <section className="queue-section" aria-label="Scanning Progress">
          <h3>Scanning in Progress ({scanQueue.length})</h3>
          <div className="queue-list">
            {scanQueue.map((item) => (
              <div key={item.queueId} className="queue-item">
                <div className="queue-item-header">
                  <span>{item.fileName}</span>
                  <span>
                    {item.stage} ({item.progress}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="documents-section" aria-label="Scanned Documents List">
        <h2>Scanned Documents ({documents.length})</h2>
        {documents.length === 0 ? (
          <p className="empty-state">
            No documents scanned yet. Upload a business card above to begin.
          </p>
        ) : (
          <div className="documents-list">
            {documents.map((doc, index) => {
              const docLabel = `Document ${String(doc.seq || index + 1).padStart(3, '0')}`;
              const name = doc.contact?.fullName || 'Unknown';
              const company = doc.contact?.companyName || 'Unknown';
              const statusText = doc.status === 'completed' ? 'Completed' : 'Failed';
              const isSelected = doc.id === selectedId;

              return (
                <div
                  key={doc.id}
                  role="button"
                  tabIndex={0}
                  className={`document-row ${isSelected ? 'document-row-selected' : ''}`}
                  onClick={() => setSelectedId(doc.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(doc.id);
                    }
                  }}
                >
                  <div className="document-row-main">
                    <span className="doc-col-id">{docLabel}</span>
                    <span className="doc-sep">|</span>
                    <span className="doc-col-name">{name}</span>
                    <span className="doc-sep">|</span>
                    <span className="doc-col-company">{company}</span>
                    <span className="doc-sep">|</span>
                    <span className={`badge badge-${doc.status}`}>{statusText}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRecord(doc.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selectedDocument && (
        <DocumentDetails
          documentRecord={selectedDocument}
          onSave={handleSaveRecord}
          onDelete={handleDeleteRecord}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}

