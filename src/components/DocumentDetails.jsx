import { useEffect, useState } from 'react';
import { buildDocumentJson } from '../utils/db';

const CONTACT_FIELDS = [
  { key: 'fullName', label: 'Full Name' },
  { key: 'companyName', label: 'Company Name' },
  { key: 'designation', label: 'Designation' },
  { key: 'email', label: 'Email Address' },
  { key: 'phone', label: 'Phone Number' },
  { key: 'alternatePhone', label: 'Alternate Phone Number' },
  { key: 'website', label: 'Website' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'pinCode', label: 'PIN Code' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'otherSocialLinks', label: 'Other Social Links (comma-separated)', isList: true },
];

function toFormState(contact) {
  const c = contact || {};
  const state = {};
  for (const field of CONTACT_FIELDS) {
    const val = c[field.key];
    if (field.isList) {
      state[field.key] = Array.isArray(val) ? val.join(', ') : val || '';
    } else {
      state[field.key] = val || '';
    }
  }
  return state;
}

export default function DocumentDetails({ documentRecord, onSave, onDelete, onClose }) {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [originalUrl, setOriginalUrl] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [formState, setFormState] = useState(() => toFormState(documentRecord.contact));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setFormState(toFormState(documentRecord.contact));
    setCopied(false);

    const previewSource = documentRecord.previewBlob || documentRecord.fileBlob;
    let pUrl = null;
    let oUrl = null;

    if (previewSource instanceof Blob) {
      pUrl = URL.createObjectURL(previewSource);
      setPreviewUrl(pUrl);
    } else {
      setPreviewUrl(null);
    }

    if (documentRecord.fileBlob instanceof Blob) {
      oUrl = URL.createObjectURL(documentRecord.fileBlob);
      setOriginalUrl(oUrl);
    } else {
      setOriginalUrl(null);
    }

    return () => {
      if (pUrl) URL.revokeObjectURL(pUrl);
      if (oUrl) URL.revokeObjectURL(oUrl);
    };
  }, [documentRecord]);

  const jsonObject = buildDocumentJson(documentRecord);
  const jsonString = JSON.stringify(jsonObject, null, 2);

  const handleFieldChange = (key, value) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const updatedContact = { ...documentRecord.contact };

    for (const field of CONTACT_FIELDS) {
      const rawVal = (formState[field.key] || '').trim();
      if (field.isList) {
        const items = rawVal
          ? rawVal
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        updatedContact[field.key] = items.length > 0 ? items : null;
      } else {
        updatedContact[field.key] = rawVal || null;
      }
    }

    // Keep emails & phoneNumbers arrays synchronized
    const existingEmails = Array.isArray(documentRecord.contact?.emails)
      ? [...documentRecord.contact.emails]
      : [];
    if (updatedContact.email) {
      const rest = existingEmails.filter(
        (em) => em.toLowerCase() !== updatedContact.email.toLowerCase()
      );
      updatedContact.emails = [updatedContact.email, ...rest];
    } else {
      updatedContact.emails = existingEmails.length > 1 ? existingEmails.slice(1) : null;
    }

    const phones = [updatedContact.phone, updatedContact.alternatePhone].filter(Boolean);
    updatedContact.phoneNumbers = phones.length > 0 ? phones : null;

    await onSave({
      ...documentRecord,
      contact: updatedContact,
    });
    setIsEditing(false);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for clipboard restrictions
      const textarea = document.createElement('textarea');
      textarea.value = jsonString;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = (documentRecord.fileName || 'document').replace(/\.[^.]+$/, '');
    a.href = url;
    a.download = `${baseName}_extracted.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isPdf =
    documentRecord.fileType === 'application/pdf' ||
    (documentRecord.fileName || '').toLowerCase().endsWith('.pdf');

  return (
    <section className="details-panel" aria-label="Document Details">
      <div className="details-header">
        <div>
          <h2>
            Document {String(documentRecord.seq || 1).padStart(3, '0')} — {documentRecord.fileName}
          </h2>
          <p className="details-meta">
            Scanned on {documentRecord.scanDate} | Status:{' '}
            <span className={`badge badge-${documentRecord.status}`}>
              {documentRecord.status === 'completed' ? 'Completed' : 'Failed'}
            </span>
          </p>
        </div>
        <div className="details-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => onDelete(documentRecord.id)}
          >
            Delete Record
          </button>
        </div>
      </div>

      {documentRecord.error && (
        <div className="error-banner">Scan Error: {documentRecord.error}</div>
      )}

      <div className="details-grid">
        <div className="card">
          <h3>Original Document Preview</h3>
          <div className="preview-box">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`Preview of ${documentRecord.fileName}`}
                className="preview-image"
              />
            ) : (
              <p className="muted">Preview unavailable</p>
            )}
          </div>
          {isPdf && originalUrl && (
            <div className="preview-footer">
              <a
                href={originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                Open Original PDF
              </a>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header-row">
            <h3>Extracted Contact Information</h3>
            {!isEditing ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setIsEditing(true)}
              >
                Edit
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setIsEditing(false);
                  setFormState(toFormState(documentRecord.contact));
                }}
              >
                Cancel
              </button>
            )}
          </div>

          {isEditing ? (
            <form onSubmit={handleSave} className="edit-form">
              {CONTACT_FIELDS.map((field) => (
                <label key={field.key} className="form-row">
                  <span>{field.label}</span>
                  <input
                    type="text"
                    value={formState[field.key] || ''}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    placeholder="null"
                  />
                </label>
              ))}
              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  Save Updated Information
                </button>
              </div>
            </form>
          ) : (
            <dl className="contact-list">
              {CONTACT_FIELDS.map((field) => {
                const value = documentRecord.contact?.[field.key];
                const display = Array.isArray(value)
                  ? value.join(', ')
                  : value || null;
                return (
                  <div key={field.key} className="contact-row">
                    <dt>{field.label}</dt>
                    <dd className={display ? '' : 'muted-null'}>
                      {display || 'null'}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </div>
      </div>

      <div className="details-grid">
        <div className="card">
          <h3>Complete Raw OCR Text</h3>
          <pre className="code-block">
            {documentRecord.rawExtractedText || '(No text extracted)'}
          </pre>
        </div>

        <div className="card">
          <div className="card-header-row">
            <h3>Generated JSON</h3>
            <div className="btn-group">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyJson}
              >
                {copied ? 'Copied!' : 'Copy JSON'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadJson}
              >
                Download JSON
              </button>
            </div>
          </div>
          <pre className="code-block">{jsonString}</pre>
        </div>
      </div>
    </section>
  );
}

