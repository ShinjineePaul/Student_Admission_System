import React, { useRef, useState } from 'react';
const API_BASE = 'http://localhost:8080/students/batch';
const palette = {
  primary: '#1e3a8a',
  danger: '#dc2626',
  warn:   '#b45309',
  bg:     '#f1f5f9',
  white:  '#ffffff',
  grayText: '#334155',
  faintRed: '#fee2e2',
  rowA: '#f8fafc',
  rowB: '#eef2ff',
};
const card = {
  background: palette.white,
  borderRadius: 12,
  boxShadow: '0 8px 20px rgba(0,0,0,0.15)',
  padding: 24,
  width: '100%',
  maxWidth: 960,
  margin: '24px auto',
};
const button = (bg = palette.primary) => ({
  backgroundColor: bg,
  color: palette.white,
  border: 'none',
  borderRadius: 8,
  padding: '10px 14px',
  fontSize: 14,
  cursor: 'pointer',
  marginRight: 10,
});
const tableWrap = {
  border: `1px solid ${palette.primary}`,
  borderRadius: 8,
  overflow: 'hidden',
  marginTop: 12,
};
const tableStyle = { width: '100%', borderCollapse: 'collapse' };
const thStyle = { backgroundColor: palette.primary, color: palette.white, padding: 10, textAlign: 'left', position: 'sticky', top: 0 };
const tdStyle = { padding: 10, borderBottom: '1px solid #e5e7eb' };

const AdminPanel = () => {
  // Upload/process state
  const [file, setFile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState(null);

  // Keep raw uploaded rows for apply/approve
  const [uploadedRecords, setUploadedRecords] = useState([]);

  // Pattern input state
  const [patternName, setPatternName] = useState('');
  const [patternDesc, setPatternDesc] = useState('');
  const [isReprocessing, setIsReprocessing] = useState(false);

  // Refs
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

  /** Reset everything */
  const resetAll = () => {
    setResult(null);
    setUploadedRecords([]);
    setPatternName('');
    setPatternDesc('');
    setIsProcessing(false);
    setIsReprocessing(false);
  };

  /** Clear previous selection so changing the same file triggers onChange */
  const onFileInputClick = (e) => { e.currentTarget.value = ''; };

  /** Handle file select */
  const onFileChange = (e) => {
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch (_) {}
      abortRef.current = null;
    }
    resetAll();
    setFile(e.target.files?.[0] ?? null);
  };

  /** Derive uploadedRecords from uploadedTable */
  
const deriveUploadedRecords = (table = []) => {
  if (!Array.isArray(table)) return [];
  return table.map((r, i) => ({
    index: Number.isFinite(Number(r.index)) ? Number(r.index) : i,
    sid: String(r.sid ?? '').trim(),
    studentName: String(r.studentName ?? '').trim(),
    department: String(r.department ?? '').trim().toUpperCase(),
    operation: String(r.operation ?? '').trim().toUpperCase(),
    effectiveDate: String(r.effectiveDate ?? '').trim(), // ✅ keep the date!
  }));
};


  /** Process batch (upload + threshold check) */
  const handleProcess = async () => {
    if (!file) {
      alert('Please select a .txt file.');
      return;
    }
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch (_) {}
    }
    abortRef.current = new AbortController();
    setIsProcessing(true);
    setResult(null);

    const form = new FormData();
    form.append('file', file);

    try {
      const res = await fetch(`${API_BASE}/process`, {
        method: 'POST',
        body: form,
        signal: abortRef.current.signal,
        cache: 'no-store',
        mode: 'cors',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setResult(data);

      // Prefer uploadedRecords; else derive from uploadedTable
      if (Array.isArray(data?.uploadedRecords)) {
        setUploadedRecords(data.uploadedRecords);
      } else if (Array.isArray(data?.uploadedTable)) {
        setUploadedRecords(deriveUploadedRecords(data.uploadedTable));
      }
    } catch (err) {
      if (err.name !== 'AbortError') alert(`Processing error: ${err.message}`);
    } finally {
      setIsProcessing(false);
      abortRef.current = null;
    }
  };

  /** Apply user-entered pattern (name + description → uploaded-only reprocess) */
  const handleApplyPattern = async () => {
    const name = (patternName || '').trim();
    const desc = (patternDesc || '').trim();

    if (!uploadedRecords.length) {
      alert('No uploaded records in context.');
      return;
    }
    if (!name || !desc) {
      alert('Pattern name and description are all required.');
      return;
    }

    if (abortRef.current) {
      try { abortRef.current.abort(); } catch (_) {}
    }
    abortRef.current = new AbortController();
    setIsReprocessing(true);

    try {
      const res = await fetch(`${API_BASE}/apply-pattern`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadedRecords, patternName: name, description: desc }),
        signal: abortRef.current.signal,
        cache: 'no-store',
        mode: 'cors',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setResult(data);

      // Keep uploadedRecords in sync
      if (Array.isArray(data?.uploadedRecords)) {
        setUploadedRecords(data.uploadedRecords);
      } else if (Array.isArray(data?.uploadedTable)) {
        setUploadedRecords(deriveUploadedRecords(data.uploadedTable));
      }

      setPatternName('');
      setPatternDesc('');
    } catch (err) {
      if (err.name !== 'AbortError') alert(`Apply pattern error: ${err.message}`);
    } finally {
      abortRef.current = null;
      setIsReprocessing(false);
    }
  };

  /** Approve & apply (deterministic DB rules) */
  const handleApproveCommit = async () => {
    if (!uploadedRecords.length) {
      alert('No uploaded records to commit.');
      return;
    }
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch (_) {}
    }
    abortRef.current = new AbortController();

    try {
      const res = await fetch(`${API_BASE}/approve-commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadedRecords }),
        signal: abortRef.current.signal,
        cache: 'no-store',
        mode: 'cors',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      if (err.name !== 'AbortError') alert(`Approval error: ${err.message}`);
    } finally {
      abortRef.current = null;
    }
  };

  /** Reject (alert + reset) */
  const handleReject = async () => {
    const reason = prompt('Optional reason for rejection:', '') || '';
    if (!uploadedRecords.length) {
      alert('No uploaded records in context.');
      return;
    }
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch (_) {}
    }
    abortRef.current = new AbortController();

    try {
      const res = await fetch(`${API_BASE}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, uploadedRecords }),
        signal: abortRef.current.signal,
        cache: 'no-store',
        mode: 'cors',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `HTTP ${res.status}`);
      }
      await res.json();
      alert('File Rejected. Resetting the page.');
      resetAll();
      if (fileInputRef.current) fileInputRef.current.value = null;
      setFile(null);
    } catch (err) {
      if (err.name !== 'AbortError') alert(`Reject error: ${err.message}`);
    } finally {
      abortRef.current = null;
    }
  };

  /** Legend list with colored badges */
  const renderPatternLegend = (detectedPatterns = []) => {
    if (!detectedPatterns.length) return null;
    return (
      <div style={{ marginTop: 12 }}>
        <strong style={{ color: palette.primary }}>Patterns identified:</strong>
        <ul style={{ marginTop: 6 }}>
          {detectedPatterns.map((p, idx) => (
            <li key={`${p.name}-${idx}`} style={{ color: '#e23a48ff' }}>
              
<span style={{
  display: 'inline-block',
  backgroundColor: '#8b5cf6', 
  color: '#fff',
  fontSize: 14, 
  padding: '4px 10px', 
  borderRadius: 999,
  marginRight: 6,
  fontWeight: 'bold'
}}>
   {p.name}
</span>
              <span style={{ marginLeft: 6 }}>
                ({p.matchCount} matches){' '}
                <em style={{ color: '#052a5dff' }}>{p.description}</em>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  /** Uploaded table renderer */
  
// ✅ Order‑sensitive renderer: shows pattern badges per row
const renderUploadedTable = (rows = [], patternColors = {}) => {
  if (!Array.isArray(rows) || rows.length === 0) return null;

  // Sort by original upload order (index). If not present, keep current order.
  const sorted = [...rows].sort((a, b) => {
    const ai = Number.isFinite(Number(a.index)) ? Number(a.index) : Number.MAX_SAFE_INTEGER;
    const bi = Number.isFinite(Number(b.index)) ? Number(b.index) : Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });

  return (
    <div style={tableWrap}>
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Index</th>
            <th style={thStyle}>SID</th>
            <th style={thStyle}>Name</th>
            <th style={thStyle}>Department</th>
            <th style={thStyle}>Operation</th>
            <th style={thStyle}>Effective Date</th>
            <th style={thStyle}>Detected Patterns</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const isFaulty = Array.isArray(r.faults) && r.faults.length > 0;
            const bg = isFaulty ? palette.faintRed : i % 2 === 0 ? palette.rowA : palette.rowB;

            return (
              <tr key={r.index ?? `${r.sid}-${i}`} style={{ backgroundColor: bg }}>
                <td style={tdStyle}>{(r.index+1) ?? (i+1)}</td>
                <td style={tdStyle}>{r.sid}</td>
                <td style={tdStyle}>{r.studentName}</td>
                <td style={tdStyle}>{r.department}</td>
                <td style={tdStyle}>{r.operation}</td>
                <td style={tdStyle}>{r.effectiveDate}</td>

                <td style={tdStyle}>
                  {Array.isArray(r.faults) && r.faults.length > 0 ? (
                    r.faults.map((f, idx) => (
                      <span
                        key={`${f}-${idx}`}
                        style={{
                          color: '#580303ff',        
                          fontSize: 14,           
                          fontWeight: 700,        
                          letterSpacing: '0.2px', 
                          textAlign:'center',
                          textDecoration: 'none',
                        }}
                      >
                        {f}
                      </span>
                    ))
                  ) : (
                    <span style={{ color: '#64748b', fontSize: 12 }}>—</span>
                  )}
                </td>

              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
   );
  }

  /** Result panel (ACCEPTED / PENDING_APPROVAL / APPROVED / REJECTED) */
  const renderResultPanel = () => {
    if (!result) return null;
    const status = result.status;

    
if (status === 'ACCEPTED') {
  const opTypes = result.operationTypeCounts || {};
  const applied = result.appliedCounts || {};
  const buckets = result.dateBucketCounts || null;

  return (
    <div style={card}>
      <h3 style={{ color: 'green', marginTop: 0 }}>
        {result.message ?? 'Approved & applied using deterministic rules.'}
      </h3>

      {/* Operations found in the uploaded file */}
      <p style={{ color: palette.grayText }}>
        From File → Insertions: {opTypes.insertions ?? 0}{' '}
        Deletions: {opTypes.deletions ?? 0}
      </p>

      {/* What actually happened in the database */}
      <p style={{ color: '#64748b' }}>
        Applied to DB → Insertions: {applied.insertions ?? 0}{' '}
        Deletions: {applied.deletions ?? 0}{' '}
        Updates: {applied.updates ?? 0}{' '}
        Skips: {applied.skips ?? 0}
      </p>
      {/* Date Range Summary table for ACCEPTED */}
      {buckets && (
        <div style={{ marginTop: 12 }}>
          <h4 style={{ color: palette.primary, marginBottom: 8, textAlign: 'center' }}>
            Date Range Summary
          </h4>

          {/* 50% width centered */}
          <div style={{ width: '50%', margin: '0 auto' }}>
            <div style={{ ...tableWrap, width: '100%' }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th style={thStyle}>Date Range</th>
                    <th style={thStyle}>Count</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={tdStyle}>Past &lt; 2 months</td>
                    <td style={tdStyle}>{buckets.pastLe2m}</td>
                  </tr>
                  <tr>
                    <td style={tdStyle}>Past ≥ 2 months</td>
                    <td style={tdStyle}>{buckets.pastGt2m}</td>
                  </tr>
                  <tr>
                    <td style={tdStyle}>Future &lt; 6 months</td>
                    <td style={tdStyle}>{buckets.futureLt6m}</td>
                  </tr>
                  <tr>
                    <td style={tdStyle}>Future ≥ 6 months</td>
                    <td style={tdStyle}>{buckets.futureGe6m}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


    
if (status === 'PENDING_APPROVAL') {
  const details = result.details || {};
  const detectedPatterns = result.detectedPatterns || [];
  const patternColors = result.patternColors || {};
  const uploadedTable = result.uploadedTable || [];
  const foundPatterns = detectedPatterns
    .filter(p => (p?.matchCount ?? 0) > 0)
    .map(p => p.name);


  const totalRecords = uploadedTable.length;

  return (
    <div style={card}>
      <h3 style={{ color: palette.warn, marginTop: 0 }}>
        {result.alert || 'INSERTION THRESHOLD EXCEEDED-FILE ON HOLD'}
      </h3>

      <div style={{ color: palette.grayText }}>
        <p>Predicted Insertions in File: {details.predictedInsertions} | Maximum Allowed: {details.allowedInsertions ?? 0}</p>
        <p>Predicted Deletions in File: {details.predictedDeletions} | Maximum Allowed: {details.allowedDeletions ?? 0}</p>
        <p>Total Records: {totalRecords}</p>
      </div>

      {result.dateBucketCounts && (
        <div style={{ width: '50%',margin: '0 auto' }}>
          <h4 style={{ color: palette.primary, marginBottom: 0, textAlign: 'center' }}>Date Range Summary</h4>
          <div style={tableWrap}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Date Range</th>
                  <th style={thStyle}>Count</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={tdStyle}>Past ≥ 2 months</td>
                  <td style={tdStyle}>{result.dateBucketCounts.pastLe2m}</td>
                </tr>
                <tr>
                  <td style={tdStyle}>Past &lt; 2 months</td>
                  <td style={tdStyle}>{result.dateBucketCounts.pastGt2m}</td>
                </tr>
                <tr>
                  <td style={tdStyle}>Future &lt; 6 months</td>
                  <td style={tdStyle}>{result.dateBucketCounts.futureLt6m}</td>
                </tr>
                <tr>
                  <td style={tdStyle}>Future ≥ 6 months</td>
                  <td style={tdStyle}>{result.dateBucketCounts.futureGe6m}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Patterns summary badge list */}
      {foundPatterns.length > 0 && (
        <div style={{ marginTop: 8, color: palette.grayText }}>
          <strong>Suggestion:</strong> {foundPatterns.join(' and ')} found in the data. Review below or refine patterns.
        </div>
      )}

      {renderPatternLegend(detectedPatterns)}
      {renderUploadedTable(uploadedTable, patternColors)}

      {/* Pattern add/comment */}
      <div style={{ marginTop: 16 }}>
        <h4 style={{ color: palette.primary, marginBottom: 8 }}>Add/Update Pattern</h4>
        <input
          type="text"
          placeholder="Pattern name (required)"
          value={patternName}
          onChange={(e) => setPatternName(e.target.value)}
          style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #cbd5e1', marginBottom: 8 }}
        />
        <textarea
          placeholder="Pattern description (required: include detection logic and action)"
          value={patternDesc}
          onChange={(e) => setPatternDesc(e.target.value)}
          rows={4}
          style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}
        />
        <div style={{ marginTop: 10 }}>
          <button style={button()} onClick={handleApplyPattern} disabled={isReprocessing}>
            {isReprocessing ? 'Saving & Reprocessing…' : 'Save & Reprocess'}
          </button>
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <button style={button()} onClick={handleApproveCommit}>
          ACCEPT & APPLY
        </button>
        <button style={button(palette.danger)} onClick={handleReject}>
          REJECT
        </button>
      </div>
    </div>
  );
}

    if (status === 'APPROVED') {
  const opTypes = result.operationTypeCounts ?? {};
  const applied = result.appliedCounts ?? {};
  return (
    <div style={card}>
      <h3 style={{ color: 'green', marginTop: 0 }}>
        {result.message ?? 'Approved & applied using deterministic rules.'}
      </h3>

      {/* Operations found in the uploaded file */}
      <p style={{ color: palette.grayText }}>
        From File → Insertions: {opTypes.insertions ?? 0}{' '}
        Deletions: {opTypes.deletions ?? 0}
      </p>

      {/* What actually happened in the database */}
      <p style={{ color: '#64748b' }}>
        Applied to DB → Insertions: {applied.insertions ?? 0}{' '}
        Deletions: {applied.deletions ?? 0}{' '}
        Updates: {applied.updates ?? 0}{' '}
        Skips: {applied.skips ?? 0}
      </p>
    </div>
  );
}

    if (status === 'REJECTED') {
      return (
        <div style={card}>
          <h3 style={{ color: palette.danger, marginTop: 0 }}>File Rejected</h3>
          <p style={{ color: palette.grayText }}>{result.reason || 'Rejected by user'}</p>
          {result.error && <pre style={{ color: palette.danger }}>{String(result.error)}</pre>}
        </div>
      );
    }

    // Fallback for unknown statuses
    return (
      <div style={card}>
        <pre>{JSON.stringify(result, null, 2)}</pre>
      </div>
    );
  };

  return (
    <div style={{ minHeight: '100vh', background: palette.bg, padding: 24 }}>
      {/* Header */}
      <div style={{ ...card, maxWidth: 960 }}>
        <h2 style={{ color: palette.primary, marginTop: 0 }}>Admin Panel</h2>
        <p style={{ color: palette.grayText, marginBottom: 12 }}>
          Upload a TXT file, preview LLM-detected patterns over uploaded rows (both when accepted and when threshold exceeds),
          then accept or reject. You can add patterns anytime to improve detection.
        </p>

        {/* Upload box */}
        <div style={{ background: palette.white, borderRadius: 8, padding: 16, border: '1px solid #cbd5e1' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt"
            onClick={onFileInputClick}
            onChange={onFileChange}
            disabled={isProcessing}
          />
          <button
            style={{ ...button(), marginLeft: 12 }}
            disabled={!file || isProcessing}
            onClick={handleProcess}
          >
            {isProcessing ? 'Processing…' : 'Process'}
          </button>
          <button
            style={{ ...button('#64748b'), marginLeft: 8 }}
            onClick={() => {
              if (fileInputRef.current) fileInputRef.current.value = null;
              setFile(null);
              if (abortRef.current) { try { abortRef.current.abort(); } catch (_) {} abortRef.current = null; }
              resetAll();
            }}
          >
            Reset
          </button>
        </div>
      </div>

     
{/* Results */}
{isProcessing && (
  <div style={card}>
    <p style={{ color: palette.primary, fontWeight: 'bold' }}>
      Processing... Please wait.
    </p>
  </div>
)}
{renderResultPanel()}
</div>
);
};

export default AdminPanel;