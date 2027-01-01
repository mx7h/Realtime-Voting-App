import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import socket from '../socket';
import { getVoterId } from '../voter';
import '../styles/PollPage.css';

function PollPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [poll, setPoll] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [voted, setVoted] = useState(false);
  const [votedIndex, setVotedIndex] = useState(null);
  const [voting, setVoting] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [connected, setConnected] = useState(socket.connected);

  // Check localStorage for prior vote (and reset when the poll changes)
  useEffect(() => {
    setVoted(false);
    setVotedIndex(null);
    setVoteError('');
    try {
      const storedVote = localStorage.getItem(`livepoll_voted_${id}`);
      if (storedVote !== null) {
        setVoted(true);
        setVotedIndex(parseInt(storedVote, 10));
      }
    } catch (err) {
      // Storage unavailable: the server still blocks repeat votes.
    }
  }, [id]);

  // Fetch poll data
  useEffect(() => {
    const controller = new AbortController();
    setPoll(null);
    setError(null);
    setLoading(true);

    const fetchPoll = async () => {
      try {
        const res = await fetch(`/api/polls/${id}`, { signal: controller.signal });
        if (!res.ok) throw new Error('Poll not found');
        const data = await res.json();
        // Keep newer live data if a socket update arrived while this request was in flight.
        setPoll((current) =>
          current && current._id === data._id && current.totalVotes > data.totalVotes ? current : data
        );
        setLoading(false);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setError(err.message);
        setLoading(false);
      }
    };
    fetchPoll();

    return () => controller.abort();
  }, [id]);

  // Socket.io: join the room (again after every reconnect) and listen for updates
  useEffect(() => {
    const join = () => {
      setConnected(true);
      socket.emit('joinPoll', id);
    };
    const onDisconnect = () => setConnected(false);
    const onUpdate = (updatedPoll) => {
      if (updatedPoll && updatedPoll._id === id) setPoll(updatedPoll);
    };

    if (socket.connected) join();
    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    socket.on('pollUpdated', onUpdate);

    return () => {
      socket.emit('leavePoll', id);
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      socket.off('pollUpdated', onUpdate);
    };
  }, [id]);

  const rememberVote = (optionIndex) => {
    setVoted(true);
    setVotedIndex(optionIndex);
    try {
      localStorage.setItem(`livepoll_voted_${id}`, optionIndex);
    } catch (err) {
      // The vote is already recorded on the server; remembering it locally is optional.
    }
  };

  const handleVote = (optionIndex) => {
    if (voted || voting) return;

    setVoteError('');
    setVoting(true);
    // The vote only counts as recorded once the server confirms it.
    socket.timeout(8000).emit(
      'submitVote',
      { pollId: id, optionIndex, voterId: getVoterId() },
      (timeoutErr, res) => {
        setVoting(false);
        if (timeoutErr || !res) {
          setVoteError('We could not reach the server. Your vote was not recorded, please try again.');
        } else if (res.ok) {
          setPoll(res.poll);
          rememberVote(optionIndex);
        } else if (res.status === 409) {
          // This browser already voted here (for example after clearing local storage).
          setVoted(true);
        } else {
          setVoteError(res.message || 'Your vote could not be recorded. Please try again.');
        }
      }
    );
  };

  const onOptionKey = (e, index) => {
    if (voted) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleVote(index);
    }
  };

  const getPercentage = (votes) => {
    if (!poll || poll.totalVotes === 0) return 0;
    return Math.round((votes / poll.totalVotes) * 100);
  };

  if (loading) {
    return (
      <div className="poll-page-container">
        <div className="loading-state">
          <div className="spinner"></div>
          <p>Loading poll...</p>
        </div>
      </div>
    );
  }

  if (error || !poll) {
    return (
      <div className="poll-page-container">
        <div className="error-state">
          <span>⚠️</span>
          <p>{error || 'Poll not found'}</p>
          <button className="back-btn" onClick={() => navigate('/')}>
            ← Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="poll-page-container">
      <div className="poll-wrapper">
        <button className="back-btn" onClick={() => navigate('/')}>
          ← Back
        </button>

        <div className="poll-header">
          <div className={`poll-live-badge ${connected ? '' : 'offline'}`} role="status">
            <span className="live-dot"></span>
            {connected ? 'LIVE' : 'RECONNECTING…'}
          </div>
          <h1 className="poll-question">{poll.question}</h1>
          <p className="poll-total-votes">
            {poll.totalVotes} {poll.totalVotes === 1 ? 'vote' : 'votes'} cast
          </p>
        </div>

        <div className="poll-options">
          {poll.options.map((option, index) => {
            const pct = getPercentage(option.votes);
            const isVotedOption = voted && votedIndex === index;
            const isWinning =
              voted &&
              poll.totalVotes > 0 &&
              option.votes === Math.max(...poll.options.map((o) => o.votes));

            return (
              <div
                key={index}
                className={`option-card ${voted ? 'voted' : 'clickable'} ${isVotedOption ? 'my-vote' : ''} ${isWinning && voted ? 'winning' : ''}`}
                onClick={() => handleVote(index)}
                role={!voted ? 'button' : undefined}
                tabIndex={!voted ? 0 : undefined}
                onKeyDown={(e) => onOptionKey(e, index)}
                aria-disabled={voting || undefined}
              >
                <div className="option-content">
                  <div className="option-top-row">
                    <span className="option-text">
                      {isVotedOption && '✓ '}
                      {option.text}
                    </span>
                    {voted && (
                      <span className="option-pct">{pct}%</span>
                    )}
                  </div>

                  {voted && (
                    <div className="progress-bar-track">
                      <div
                        className={`progress-bar-fill ${isWinning ? 'winning-bar' : ''}`}
                        style={{ width: `${pct}%` }}
                        role="progressbar"
                        aria-label={option.text}
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      ></div>
                    </div>
                  )}

                  {voted && (
                    <span className="option-votes">
                      {option.votes} {option.votes === 1 ? 'vote' : 'votes'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {voteError && (
          <p className="vote-error" role="alert">{voteError}</p>
        )}
        {!voted && (
          <p className="vote-prompt">👆 Click an option to cast your vote</p>
        )}
        {voted && (
          <p className="voted-notice">✅ Your vote has been recorded. Results update live!</p>
        )}
      </div>
    </div>
  );
}

export default PollPage;
