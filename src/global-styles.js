// Stylesheets for the whole site, in one fixed order.
//
// Before route-level code splitting every page's CSS ended up in a single
// main.css, in exactly this order. The site's look depends on that cascade
// (e.g. the home page relies on Bootstrap's typography and on rules from
// other pages' CSS), so all of it stays global and in this order; only the
// pages' JavaScript is loaded on demand. Imported first in src/index.js.
// When adding a new page CSS file, import it from its component as usual.
import "./app/sections/common/Footer.css";
import "./app/components/SocialBtn.css";
import "./app/sections/common/header2.css";
import "./app/sections/home/index2/Client.css";
import "./app/sections/home/index2/copmay.css";
import "./app/components/IT blogs/BlogGridPage.css";
import "./app/components/contactus/ContactPage.css";
import "./app/sections/home/index2/SectionSlider2.css";
import "./app/sections/home/index2/Stats.css";
import "./app/components/Contact-Form/ContactForm.css";
import "./app/sections/home/index2/place.css";
import "./app/sections/home/index2/contact.css";
import "bootstrap/dist/css/bootstrap.min.css";
import "./app/components/Courses/courses.css";
import "./app/components/Careers/Careers.css";
import "./app/components/Careers/ApplyJobForm.css";
import "./app/components/Placement/placement.css";
import "./app/components/contactForm/ContactFormPage.css";
import "./app/components/syllabus/SyllabusDownload.css";
import "./app/components/Events/Events.css";
import "./app/quiz/QuizPage.css";
import "./app/quiz/MessageModal.css";
