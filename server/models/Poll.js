const mongoose = require('mongoose');

const optionSchema = new mongoose.Schema({
  text: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  votes: {
    type: Number,
    default: 0,
    min: 0,
  },
});

const pollSchema = new mongoose.Schema({
  question: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
  },
  options: {
    type: [optionSchema],
    validate: {
      validator: (v) => v.length >= 2 && v.length <= 6,
      message: 'A poll must have between 2 and 6 options.',
    },
  },
  totalVotes: {
    type: Number,
    default: 0,
    min: 0,
  },
  // Anonymous voter ids that already voted; never sent to clients.
  voters: {
    type: [String],
    default: [],
    select: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Poll', pollSchema);
