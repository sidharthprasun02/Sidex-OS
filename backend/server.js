require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/userModel");
const createApp = require("./app");
const Course = mongoose.model("Course",new mongoose.Schema({
  _id:String, name:String, teacher:String, students:[String], archived:Boolean,
  version:Number, attendance:[Object], assessments:[Object], assignments:[Object], log:[Object]
}));
const Notice = mongoose.model("Notice", new mongoose.Schema({
  body: String, author: String, createdAt: { type: Date, default: Date.now }
}));

async function start() {
  const { MONGO_URL, JWT_SECRET_KEY, CLIENT_ORIGIN, PORT = 8080 } = process.env;
  if (!MONGO_URL || !CLIENT_ORIGIN || !JWT_SECRET_KEY || JWT_SECRET_KEY.length < 32)
    throw new Error("Missing configuration");
  await mongoose.connect(MONGO_URL);
  await User.init();
  const store = {
    courses: filter => Course.find(filter).lean(),
    course: id => Course.findById(id).lean(),
    insert: data => Course.create(data),
    save: async ({_id,version,...fields}) => (await Course.replaceOne(
      {_id,version:version-1},{_id,version,...fields})).matchedCount === 1,
    removeNotice: async id => mongoose.isObjectIdOrHexString(id) && !!await Notice.findByIdAndDelete(id),
    ready: () => mongoose.connection.readyState === 1,
    find: username => User.findOne({ username }),
    get: id => User.findById(id),
    create: data => User.create(data),
    list: () => User.find({}, "username role").sort({username:1}),
    change: (username, role) => User.findOneAndUpdate(
      { username, role: { $ne: "admin" } }, { role }, { new: true }),
    post: data => Notice.create(data),
    notices: () => Notice.find().sort({createdAt:-1}).limit(30)
  };
  createApp(store, JWT_SECRET_KEY, CLIENT_ORIGIN).listen(PORT, "0.0.0.0",
    () => console.log("Sidex OS API listening on", PORT));
}
start().catch(error => {
  console.error("Startup failed. Check environment and MongoDB connectivity.", error.name);
  process.exit(1);
});
