import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { meetingAPI } from '../services/api';
import './CreateMeeting.css';

const CreateMeeting = () => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    scheduled_date: '',
  });
  const [participants, setParticipants] = useState([
    { name: '', email: '' }
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleParticipantChange = (index, field, value) => {
    const newParticipants = [...participants];
    newParticipants[index][field] = value;
    setParticipants(newParticipants);
  };

  const addParticipant = () => {
    setParticipants([...participants, { name: '', email: '' }]);
  };

  const removeParticipant = (index) => {
    const newParticipants = participants.filter((_, i) => i !== index);
    setParticipants(newParticipants);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Filter out empty participants
      const validParticipants = participants.filter(
        (p) => p.name.trim() && p.email.trim()
      );

      const meetingData = {
        title: formData.title,
        description: formData.description,
        scheduled_date: formData.scheduled_date || null,
        participants: validParticipants,
      };

      const response = await meetingAPI.createMeeting(meetingData);
      navigate(`/meeting/${response.data.id}`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create meeting');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="create-meeting-container">
      <div className="create-meeting-header">
        <div className="header-content">
          <h1 className="page-title">Create New Meeting</h1>
          <button onClick={() => navigate('/dashboard')} className="btn btn-secondary">
            Back to Dashboard
          </button>
        </div>
      </div>

      <div className="container">
        <div className="card create-meeting-card">
          {error && <div className="error-message">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="input-group">
              <label>Meeting Title *</label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="Enter meeting title"
                required
              />
            </div>

            <div className="input-group">
              <label>Description</label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Enter meeting description"
                rows="4"
              />
            </div>

            <div className="input-group">
              <label>Scheduled Date & Time</label>
              <input
                type="datetime-local"
                name="scheduled_date"
                value={formData.scheduled_date}
                onChange={handleChange}
              />
            </div>

            <div className="input-group">
              <label>Meeting Participants</label>
              <small className="input-hint" style={{ marginBottom: '15px', display: 'block' }}>
                Add participants who will receive the meeting summary via email
              </small>

              <div className="participants-list">
                {participants.map((participant, index) => (
                  <div key={index} className="participant-row">
                    <div className="participant-number">{index + 1}</div>
                    <input
                      type="text"
                      placeholder="Participant Name"
                      value={participant.name}
                      onChange={(e) => handleParticipantChange(index, 'name', e.target.value)}
                      className="participant-input"
                      required={index === 0}
                    />
                    <input
                      type="email"
                      placeholder="email@example.com"
                      value={participant.email}
                      onChange={(e) => handleParticipantChange(index, 'email', e.target.value)}
                      className="participant-input"
                      required={index === 0}
                    />
                    {participants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeParticipant(index)}
                        className="btn-remove-participant"
                        title="Remove participant"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addParticipant}
                className="btn btn-add-participant"
              >
                + Add Another Participant
              </button>
            </div>

            <div className="form-actions">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Creating...' : 'Create Meeting'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default CreateMeeting;
