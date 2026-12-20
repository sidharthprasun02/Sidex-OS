const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const text = value => typeof value === "string" ? value.trim() : "";
const profile = user => ({username:user.username, role:user.role || "student"});
const invalid = res => res.status(401).json({message:"Check your username, password and role."});

module.exports = (store, secret) => {
  function session(user, res) {
    const token = jwt.sign({sub:String(user._id)}, secret, {expiresIn:"8h"});
    res.json({...profile(user), token});
  }
  return {
    async signup(req, res) {
      const {password, role} = req.body;
      const username = text(req.body.username);
      const email = text(req.body.email).toLowerCase();
      const phone = text(String(req.body.mobNo ?? ""));
      if (role && role !== "student") return res.status(403).json({message:"Student registration only."});
      if (!/^[\w.-]{3,40}$/.test(username) || !/^\S+@\S+\.\S+$/.test(email) ||
          !/^\d{10}$/.test(phone) || typeof password !== "string" ||
          password.length < 10 || Buffer.byteLength(password) > 72)
        return res.status(400).json({message:"Use a valid email, 10-digit mobile, 3–40 character username and a password of 10–72 bytes."});
      const user = await store.create({username,email,mobNo:Number(phone),role:"student",
        password:await bcrypt.hash(password,12)});
      session(user,res);
    },
    async login(req,res) {
      const {password,role} = req.body;
      const username = text(req.body.username);
      if (!username || typeof password !== "string" || !password) return invalid(res);
      const user = await store.find(username);
      if (!user || !(await bcrypt.compare(password,user.password)) || role !== profile(user).role)
        return invalid(res);
      session(user,res);
    },
    async authenticate(req,res,next) {
      let id;
      try {
        const token = req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
        id = jwt.verify(token,secret,{algorithms:["HS256"]}).sub;
        if (!id) throw new Error();
      } catch {
        return res.status(401).json({message:"Sign in again."});
      }
      const user = await store.get(id);
      if (!user) return invalid(res);
      req.user = profile(user);
      next();
    },
    allow: (...roles) => (req,res,next) => roles.includes(req.user.role)
      ? next() : res.status(403).json({message:"Access denied. Refresh to check your role."}),
    me: (req,res) => res.json(req.user),
    async users(req,res) { res.json((await store.list()).map(profile)); },
    async changeRole(req,res) {
      const {role} = req.body;
      if (!["student","faculty"].includes(role))
        return res.status(400).json({message:"Select student or faculty."});
      const user = await store.change(req.params.username,role);
      if (!user) return res.status(404).json({message:"Account unavailable."});
      res.json(profile(user));
    },
    async publish(req,res) {
      const body = text(req.body.body);
      if (!body || body.length > 500) return res.status(400).json({message:"Enter 1–500 characters."});
      res.status(201).json(await store.post({body, author:req.user.username}));
    }
  };
};
