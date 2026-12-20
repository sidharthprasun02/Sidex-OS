const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const userSchema = new Schema({
  role: { type: String, enum: ["student", "faculty", "admin"], default: "student" },
  email: {
    type: String,
    required: true,
    unique: true,
  },
  mobNo: {
    type: Number,
    required: true,
    unique: true,
  },
  username: {
    type: String,
    required: true,
    unique: true,
  },

  password: {
    type: String,
    required: true,
  },
});

module.exports = userSchema;
