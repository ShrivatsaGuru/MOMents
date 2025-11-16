import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { meetingAPI } from '../services/api';
import jsPDF from 'jspdf';
import './MeetingDetail.css';

const WS_URL = process.env.REACT_APP_WS_URL || 'ws://localhost:8000';

const MeetingDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('upload');

  // Upload state
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [summary, setSummary] = useState('');
  const [processingStatus, setProcessingStatus] = useState('');

  const mediaRecorderRef = useRef(null);
  const websocketRef = useRef(null);
  const streamRef = useRef(null);
  const transcriptRef = useRef(null);

  const fetchMeeting = useCallback(async () => {
    try {
      const response = await meetingAPI.getMeeting(id);
      setMeeting(response.data);

      // If there's already a transcript, show it
      if (response.data.transcripts && response.data.transcripts.length > 0) {
        const transcript = response.data.transcripts[0];
        setFinalTranscript(transcript.raw_transcript);
        setSummary(transcript.formatted_summary);
        setActiveTab('transcript');
      }

      setLoading(false);
    } catch (err) {
      setError('Failed to load meeting');
      setLoading(false);
    }
  }, [id]);

  // Check if MOM already exists
  const hasMOM = meeting?.transcripts && meeting.transcripts.length > 0;

  useEffect(() => {
    fetchMeeting();
  }, [fetchMeeting]);

  // Auto-scroll transcript to bottom when new content arrives
  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [liveTranscript]);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setUploadFile(file);
    }
  };

  const handleUpload = async () => {
    if (!uploadFile) {
      setError('Please select an audio file');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const response = await meetingAPI.uploadAudio(id, uploadFile);
      setFinalTranscript(response.data.raw_transcript);
      setSummary(response.data.formatted_summary);
      setActiveTab('transcript');
      await fetchMeeting();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to upload audio');
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    try {
      setError('');
      setLiveTranscript('');
      setProcessingStatus('');

      // Check if browser supports getUserMedia
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Your browser does not support audio recording. Please use Chrome, Edge, or Firefox.');
        return;
      }

      console.log('Requesting microphone access...');

      // Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000
        }
      });

      console.log('✓ Microphone access granted!');
      console.log('Audio tracks:', stream.getAudioTracks());
      streamRef.current = stream;

      // Check supported MIME types
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      console.log(`Using MIME type: ${mimeType}`);

      // Create MediaRecorder
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: mimeType,
        audioBitsPerSecond: 128000
      });

      mediaRecorderRef.current = mediaRecorder;

      // Create WebSocket connection
      const ws = new WebSocket(`${WS_URL}/api/transcription/live/${id}`);
      websocketRef.current = ws;

      ws.onopen = () => {
        console.log('✓ WebSocket connected to backend');

        // Start recording and send data
        mediaRecorder.addEventListener('dataavailable', async (event) => {
          if (event.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            console.log(`📤 Sending ${event.data.size} bytes of audio (${mimeType})`);
            ws.send(event.data);
          }
        });

        // Start MediaRecorder with chunks every 250ms
        mediaRecorder.start(250);
        setIsRecording(true);

        console.log('✓ Recording started! Speak now...');
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log('WebSocket message received:', data);

        if (data.type === 'transcript') {
          // Update live transcript with real-time text
          if (data.is_final) {
            // Final transcript - add with space
            setLiveTranscript((prev) => prev + data.text + ' ');
          } else {
            // Interim transcript - just show it (will be replaced by final)
            setLiveTranscript((prev) => prev + data.text + ' ');
          }
        } else if (data.type === 'summary') {
          // Recording complete, show summary
          console.log('✅ Summary received!');
          setFinalTranscript(data.raw_transcript);
          setSummary(data.formatted_summary);
          setIsRecording(false);
          setProcessingStatus('');
          setActiveTab('transcript');
        } else if (data.type === 'status') {
          // Status message (e.g., "Recording started", "Processing...")
          console.log('📢 Status:', data.message);
          setProcessingStatus(data.message);
        } else if (data.type === 'error') {
          setError(data.message || 'An error occurred');
          setIsRecording(false);
          setProcessingStatus('');
        } else if (data.error) {
          // Legacy error format
          setError(data.error);
          setIsRecording(false);
          setProcessingStatus('');
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setError('Connection error. Make sure the backend server is running.');
      };

      ws.onclose = () => {
        console.log('✅ WebSocket closed by backend');
        setIsRecording(false);
        setProcessingStatus('');
        // Refresh meeting data to show updated status
        fetchMeeting();
      };

    } catch (err) {
      console.error('Error starting recording:', err);
      console.error('Error name:', err.name);
      console.error('Error message:', err.message);

      // Stop any partial streams
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }

      // Provide specific error messages based on error type
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError(`Microphone permission denied.

HOW TO FIX:
1. Click the lock/info icon in your browser's address bar
2. Find "Microphone" settings
3. Change to "Allow"
4. Refresh this page and try again

If that doesn't work, try this in Chrome: chrome://settings/content/microphone`);
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError(`No microphone found.

TROUBLESHOOTING:
1. Make sure your microphone is plugged in
2. Check Windows Sound Settings (right-click speaker icon → Sounds → Recording)
3. Make sure your microphone is enabled and set as default
4. Refresh this page after connecting your microphone
5. Try restarting your browser

Current browser: ${navigator.userAgent.includes('Chrome') ? 'Chrome' : navigator.userAgent.includes('Firefox') ? 'Firefox' : navigator.userAgent.includes('Edg') ? 'Edge' : 'Unknown'}`);
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        setError(`Microphone is being used by another application.

TROUBLESHOOTING:
1. Close other apps that might use the microphone (Zoom, Teams, Skype, Discord, etc.)
2. Check Windows Sound Settings to see what's using it
3. Try restarting your browser
4. If nothing works, restart your computer`);
      } else if (err.name === 'OverconstrainedError') {
        setError(`Microphone constraints issue.

This is a technical error - the microphone exists but doesn't support the requested settings.
Try using a different microphone or browser.

Error: ${err.message}`);
      } else if (err.name === 'SecurityError') {
        setError(`Security error.

You must access this site via:
- http://localhost:3000
- http://127.0.0.1:3000

Current URL: ${window.location.href}`);
      } else {
        setError(`Microphone access failed: ${err.message}

TROUBLESHOOTING:
1. Press F12 to open browser console and check for errors
2. Make sure you're using Chrome, Edge, or Firefox
3. Try refreshing the page
4. Check browser microphone permissions
5. Make sure your microphone is working in other apps

Error type: ${err.name || 'Unknown'}
Browser: ${navigator.userAgent}`);
      }
    }
  };

  const stopRecording = () => {
    console.log('⏹ Stopping recording...');

    // Stop MediaRecorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }

    // Stop microphone stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    // Send stop signal but DON'T close WebSocket yet
    // Let backend send summary first, then it will close
    if (websocketRef.current && websocketRef.current.readyState === WebSocket.OPEN) {
      console.log('📤 Sending stop signal to backend...');
      websocketRef.current.send(JSON.stringify({ type: 'stop' }));
      // DON'T close here - backend will close after sending summary
    }

    setIsRecording(false);
    setProcessingStatus('Generating MOM...');
  };

  const downloadTranscript = () => {
    if (!finalTranscript) return;

    try {
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 20;
      const maxLineWidth = pageWidth - 2 * margin;

      let yPosition = margin;

      // Add title
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Meeting Transcript', margin, yPosition);
      yPosition += 10;

      // Add meeting info
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Meeting: ${meeting.title}`, margin, yPosition);
      yPosition += 7;

      if (meeting.scheduled_date) {
        pdf.text(`Date: ${formatDate(meeting.scheduled_date)}`, margin, yPosition);
        yPosition += 7;
      }

      yPosition += 5;
      pdf.setLineWidth(0.5);
      pdf.line(margin, yPosition, pageWidth - margin, yPosition);
      yPosition += 10;

      // Add transcript content
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');

      const lines = pdf.splitTextToSize(finalTranscript, maxLineWidth);

      for (let i = 0; i < lines.length; i++) {
        if (yPosition + 7 > pageHeight - margin) {
          pdf.addPage();
          yPosition = margin;
        }
        pdf.text(lines[i], margin, yPosition);
        yPosition += 7;
      }

      pdf.save(`${meeting.title}_transcript.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      setError('Failed to generate PDF');
    }
  };

  const downloadSummary = () => {
    if (!summary) return;

    try {
      const pdf = new jsPDF();
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 20;
      const maxLineWidth = pageWidth - 2 * margin;

      let yPosition = margin;

      // Add title
      pdf.setFontSize(18);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Minutes of Meeting (MOM)', margin, yPosition);
      yPosition += 10;

      // Add meeting info
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Meeting: ${meeting.title}`, margin, yPosition);
      yPosition += 7;

      if (meeting.scheduled_date) {
        pdf.text(`Date: ${formatDate(meeting.scheduled_date)}`, margin, yPosition);
        yPosition += 7;
      }

      yPosition += 5;
      pdf.setLineWidth(0.5);
      pdf.line(margin, yPosition, pageWidth - margin, yPosition);
      yPosition += 10;

      // Add summary content
      pdf.setFontSize(11);
      pdf.setFont('helvetica', 'normal');

      const lines = pdf.splitTextToSize(summary, maxLineWidth);

      for (let i = 0; i < lines.length; i++) {
        if (yPosition + 7 > pageHeight - margin) {
          pdf.addPage();
          yPosition = margin;
        }
        pdf.text(lines[i], margin, yPosition);
        yPosition += 7;
      }

      pdf.save(`${meeting.title}_MOM.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      setError('Failed to generate PDF');
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  if (!meeting) {
    return <div className="error-message">Meeting not found</div>;
  }

  return (
    <div className="meeting-detail-container">
      <div className="meeting-detail-header">
        <div className="header-content">
          <div>
            <h1 className="meeting-detail-title">{meeting.title}</h1>
            <div className="meeting-status-badge" data-status={meeting.status}>
              {meeting.status}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button onClick={() => navigate('/dashboard')} className="btn btn-secondary">
              Back to Dashboard
            </button>
          </div>
        </div>
      </div>

      <div className="container">
        {error && <div className="error-message">{error}</div>}

        <div className="meeting-info card">
          <h2>Meeting Information</h2>
          {meeting.description && <p className="meeting-desc">{meeting.description}</p>}
          <div className="info-grid">
            <div className="info-item">
              <span className="info-label">Created:</span>
              <span className="info-value">{formatDate(meeting.created_at)}</span>
            </div>
            {meeting.scheduled_date && (
              <div className="info-item">
                <span className="info-label">Scheduled:</span>
                <span className="info-value">{formatDate(meeting.scheduled_date)}</span>
              </div>
            )}
            {meeting.participants && meeting.participants.length > 0 && (
              <div className="info-item">
                <span className="info-label">Participants:</span>
                <span className="info-value">
                  {meeting.participants.map((p) => p.email).join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="tabs">
          <button
            className={`tab ${activeTab === 'upload' ? 'active' : ''}`}
            onClick={() => !hasMOM && setActiveTab('upload')}
            disabled={hasMOM}
            title={hasMOM ? "MOM already generated for this meeting" : ""}
          >
            Upload Audio
          </button>
          <button
            className={`tab ${activeTab === 'record' ? 'active' : ''}`}
            onClick={() => !hasMOM && setActiveTab('record')}
            disabled={hasMOM}
            title={hasMOM ? "MOM already generated for this meeting" : ""}
          >
            Live Recording
          </button>
          <button
            className={`tab ${activeTab === 'transcript' ? 'active' : ''}`}
            onClick={() => setActiveTab('transcript')}
            disabled={!finalTranscript}
          >
            Transcript & Summary
          </button>
        </div>

        {activeTab === 'upload' && (
          <div className="card">
            <h2>Upload Pre-recorded Meeting</h2>
            {hasMOM ? (
              <div className="mom-exists-message">
                <div className="info-icon">ℹ️</div>
                <div>
                  <h3>MOM Already Generated</h3>
                  <p>This meeting already has a Minutes of Meeting (MOM) generated. Each meeting can only have one MOM.</p>
                  <p>Please view the transcript and summary in the "Transcript & Summary" tab.</p>
                </div>
              </div>
            ) : (
            <div className="upload-section">
              <input
                type="file"
                accept="audio/*,video/*"
                onChange={handleFileChange}
                className="file-input"
              />
              {uploadFile && (
                <p className="file-name">Selected: {uploadFile.name}</p>
              )}
              <button
                onClick={handleUpload}
                className="btn btn-primary"
                disabled={!uploadFile || uploading}
              >
                {uploading ? 'Processing...' : 'Upload & Transcribe'}
              </button>
            </div>
            )}
          </div>
        )}

        {activeTab === 'record' && (
          <div className="card">
            <h2>Live Meeting Recording</h2>
            {hasMOM ? (
              <div className="mom-exists-message">
                <div className="info-icon">ℹ️</div>
                <div>
                  <h3>MOM Already Generated</h3>
                  <p>This meeting already has a Minutes of Meeting (MOM) generated. Each meeting can only have one MOM.</p>
                  <p>Please view the transcript and summary in the "Transcript & Summary" tab.</p>
                </div>
              </div>
            ) : (
            <div className="recording-section">
              {!isRecording ? (
                <div>
                  <p className="recording-instructions">
                    Click the button below to start recording your meeting.
                    Speak clearly and the transcript will appear in real-time below.
                  </p>
                  <button onClick={startRecording} className="btn btn-primary btn-large">
                    🎤 Start Recording
                  </button>
                </div>
              ) : (
                <>
                  <button onClick={stopRecording} className="btn btn-danger btn-large">
                    ⏹ Stop Recording
                  </button>
                  <div className="recording-indicator">
                    <span className="pulse"></span>
                    Recording in progress... Speak now!
                  </div>
                  <div className="live-transcript-box">
                    <div className="live-transcript-header">
                      <h3>📝 Real-Time Transcript</h3>
                      <small>Your words appear here as you speak</small>
                    </div>
                    <div className="live-transcript-content" ref={transcriptRef}>
                      {liveTranscript || 'Start speaking... Your transcript will appear here.'}
                    </div>
                  </div>
                </>
              )}

              {/* Processing Status */}
              {processingStatus && (
                <div className="processing-status">
                  <div className="processing-spinner"></div>
                  <p>{processingStatus}</p>
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {activeTab === 'transcript' && (
          <div className="transcript-section">
            {(finalTranscript || summary) && (
              <div className="download-buttons">
                <button
                  onClick={downloadTranscript}
                  className="btn-download"
                  disabled={!finalTranscript}
                >
                  📄 Download Transcript
                </button>
                <button
                  onClick={downloadSummary}
                  className="btn-download"
                  disabled={!summary}
                >
                  📋 Download Summary (MOM)
                </button>
              </div>
            )}

            {finalTranscript && (
              <div className="card">
                <h2>Meeting Transcript</h2>
                <div className="transcript-content">
                  <pre>{finalTranscript}</pre>
                </div>
              </div>
            )}

            {summary && (
              <div className="card">
                <h2>Meeting Summary (MOM)</h2>
                <div className="summary-content">
                  <pre>{summary}</pre>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MeetingDetail;
