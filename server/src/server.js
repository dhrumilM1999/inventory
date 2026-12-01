require("dotenv").config();

const app = require("./app");
const port = process.env.PORT || 5000;

if (!process.env.SUPABASE_URL ||
    !process.env.SUPABASE_ANON_KEY ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing Supabase environment variables. Check server/.env.");
  process.exit(1);
}

app.listen(port, () => {
  console.log(`Inventory API listening on port ${port}`);
});
