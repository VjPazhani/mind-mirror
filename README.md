# mind-mirror

Use Node.js 24 and a MongoDB database. Add the connection settings to `.env.local` in the project root.

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=mind_mirror
```

```sh
npm ci --engine-strict
npm run dev
```

Open [localhost:3000](http://localhost:3000). A browser profile keeps its diary through a cookie. **Load Sample Messy Day** opens the ten sample thoughts in a separate demo diary.
