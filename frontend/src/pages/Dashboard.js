import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { meetingAPI } from '../services/api';
import './Dashboard.css';

const Dashboard = () => {
  const [meetings, setMeetings] = useState([]);
  const [searchKeywords, setSearchKeywords] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    fetchMeetings();
  }, []);

  const fetchMeetings = async () => {
    try {
      const response = await meetingAPI.getMeetings();
      setMeetings(response.data);
      setLoading(false);
    } catch (err) {
      setError('Failed to load meetings');
      setLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchKeywords.trim()) {
      fetchMeetings();
      return;
    }

    try {
      const response = await meetingAPI.searchMeetings(searchKeywords);
      setMeetings(response.data);
    } catch (err) {
      setError('Search failed');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleDeleteMeeting = async (e, meetingId) => {
    e.stopPropagation(); // Prevent card click navigation
    if (window.confirm('Are you sure you want to delete this meeting? This action cannot be undone.')) {
      try {
        await meetingAPI.deleteMeeting(meetingId);
        fetchMeetings(); // Refresh the list
      } catch (err) {
        setError('Failed to delete meeting');
      }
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

  // Separate meetings into upcoming and history
  const now = new Date();
  const upcomingMeetings = meetings.filter(meeting =>
    meeting.scheduled_date && new Date(meeting.scheduled_date) > now
  );
  const historyMeetings = meetings.filter(meeting =>
    !meeting.scheduled_date || new Date(meeting.scheduled_date) <= now
  );

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <div className="header-content">
          <h1 className="dashboard-title">MOMents</h1>
          <div className="header-actions">
            <span className="user-name">Welcome, {user?.username}!</span>
            <button onClick={handleLogout} className="btn btn-secondary">
              Logout
            </button>
          </div>
        </div>
      </div>

      <div className="container">
        <div className="search-section card">
          <div className="search-header">
            <h2>Meeting Dashboard</h2>
            <button
              onClick={() => navigate('/create-meeting')}
              className="btn btn-primary"
            >
              + Create New Meeting
            </button>
          </div>

          <div className="search-bar">
            <input
              type="text"
              placeholder="Search meetings by keywords..."
              value={searchKeywords}
              onChange={(e) => setSearchKeywords(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
            />
            <button onClick={handleSearch} className="btn btn-primary">
              Search
            </button>
          </div>
        </div>

        {error && <div className="error-message">{error}</div>}

        {meetings.length === 0 ? (
          <div className="no-meetings">
            <p>No meetings found. Create your first meeting to get started!</p>
          </div>
        ) : (
          <>
            {/* Upcoming Meetings Section */}
            {upcomingMeetings.length > 0 && (
              <div className="meetings-section">
                <h2 className="section-title">📅 Upcoming Meetings</h2>
                <div className="meetings-grid">
                  {upcomingMeetings.map((meeting) => (
                    <div
                      key={meeting.id}
                      className="meeting-card"
                      onClick={() => navigate(`/meeting/${meeting.id}`)}
                    >
                      <button
                        className="delete-btn"
                        onClick={(e) => handleDeleteMeeting(e, meeting.id)}
                        title="Delete meeting"
                      >
                        ×
                      </button>
                      <div className="meeting-status-badge" data-status={meeting.status}>
                        {meeting.status}
                      </div>
                      <h3 className="meeting-title">{meeting.title}</h3>
                      {meeting.description && (
                        <p className="meeting-description">{meeting.description}</p>
                      )}
                      <div className="meeting-meta">
                        <div className="meta-item">
                          <span className="meta-label">Created:</span>
                          <span className="meta-value">{formatDate(meeting.created_at)}</span>
                        </div>
                        {meeting.scheduled_date && (
                          <div className="meta-item">
                            <span className="meta-label">Scheduled:</span>
                            <span className="meta-value">{formatDate(meeting.scheduled_date)}</span>
                          </div>
                        )}
                        {meeting.participants && meeting.participants.length > 0 && (
                          <div className="meta-item">
                            <span className="meta-label">Participants:</span>
                            <span className="meta-value">{meeting.participants.length}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* History of Meetings Section */}
            {historyMeetings.length > 0 && (
              <div className="meetings-section">
                <h2 className="section-title">📚 History of Meetings</h2>
                <div className="meetings-grid">
                  {historyMeetings.map((meeting) => (
                    <div
                      key={meeting.id}
                      className="meeting-card"
                      onClick={() => navigate(`/meeting/${meeting.id}`)}
                    >
                      <button
                        className="delete-btn"
                        onClick={(e) => handleDeleteMeeting(e, meeting.id)}
                        title="Delete meeting"
                      >
                        ×
                      </button>
                      <div className="meeting-status-badge" data-status={meeting.status}>
                        {meeting.status}
                      </div>
                      <h3 className="meeting-title">{meeting.title}</h3>
                      {meeting.description && (
                        <p className="meeting-description">{meeting.description}</p>
                      )}
                      <div className="meeting-meta">
                        <div className="meta-item">
                          <span className="meta-label">Created:</span>
                          <span className="meta-value">{formatDate(meeting.created_at)}</span>
                        </div>
                        {meeting.scheduled_date && (
                          <div className="meta-item">
                            <span className="meta-label">Scheduled:</span>
                            <span className="meta-value">{formatDate(meeting.scheduled_date)}</span>
                          </div>
                        )}
                        {meeting.participants && meeting.participants.length > 0 && (
                          <div className="meta-item">
                            <span className="meta-label">Participants:</span>
                            <span className="meta-value">{meeting.participants.length}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
