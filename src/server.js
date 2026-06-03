import { createApp } from './app.js';

const port = process.env.PORT || 3000;
createApp().listen(port, () => console.log(`Online enrolment MVP running at http://localhost:${port}`));
