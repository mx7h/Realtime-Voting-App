const mongoose = require('mongoose');
const Poll = require('./models/Poll');

const VOTER_ID = /^[A-Za-z0-9_-]{16,64}$/;

const isPollId = (value) => typeof value === 'string' && mongoose.isValidObjectId(value);

// One atomic update records the vote, so simultaneous votes are never lost and the
// same voter id cannot be counted twice for a poll.
// Resolves to { poll } on success or { status, message } on a client error.
const castVote = async (pollId, optionIndex, voterId) => {
  if (!isPollId(pollId)) return { status: 404, message: 'Poll not found' };
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 5) {
    return { status: 400, message: 'Invalid option' };
  }
  if (typeof voterId !== 'string' || !VOTER_ID.test(voterId)) {
    return { status: 400, message: 'Invalid voter id' };
  }

  const optionPath = `options.${optionIndex}`;
  const poll = await Poll.findOneAndUpdate(
    {
      _id: pollId,
      [optionPath]: mongoose.trusted({ $exists: true }),
      voters: mongoose.trusted({ $ne: voterId }),
    },
    {
      $inc: { [`${optionPath}.votes`]: 1, totalVotes: 1 },
      $addToSet: { voters: voterId },
    },
    { new: true }
  ).select('-voters');

  if (poll) return { poll };

  // Nothing matched: work out why so the caller can explain it.
  const existing = await Poll.findById(pollId).select('options');
  if (!existing) return { status: 404, message: 'Poll not found' };
  if (optionIndex >= existing.options.length) return { status: 400, message: 'Invalid option' };
  return { status: 409, message: 'You have already voted in this poll' };
};

module.exports = { castVote, isPollId };
