import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";

// Home page: part of the main bundle so it renders as soon as the app loads
import Home2Page from "../app/components/home/index2";

// NOTE: this file is entirely commented out (no default export), so the
// /courses/mobile-application route is broken; kept as a static import so
// its behaviour doesn't change here.
import MoblieApplicationPage from "../app/components/Courses/MoblieApplicationPage";

/* Every page except the home page is loaded on demand (own JS/CSS chunk) */
const AboutUsPage = lazy(() => import("../app/components/company/about-us"));
const FAQPage = lazy(() => import("../app/components/company/faq"));
const GalleryPage = lazy(() => import("../app/components/company/gallery"));
const IconsPage = lazy(() => import("../app/components/company/icons"));
const PricingPage = lazy(() => import("../app/components/company/pricing"));
const TeamPage = lazy(() => import("../app/components/company/team"));
const TestimonialsPage = lazy(() => import("../app/components/company/testimonials"));
const WhyChooseUsPage = lazy(() => import("../app/components/company/why-choose-us"));
const MissionVisionPage = lazy(() => import("../app/components/IT solutions/mission-vision"));
const ServicesPage = lazy(() => import("../app/components/IT solutions/services/services"));
const ServicesDetailPage = lazy(() => import("../app/components/IT solutions/services/detail"));
const BlogGridPage = lazy(() => import("../app/components/IT blogs/blog-grid"));
const ContactUsPage = lazy(() => import("../app/components/contactus/contact-us"));
const Home1Page = lazy(() => import("../app/components/home/index"));
const FullStackDevelopmentPage = lazy(() => import("../app/components/Courses/FullStackDevelopmentPage"));
const FrontendDevelopmentPage = lazy(() => import("../app/components/Courses/FrontendDevelopmentPage"));
const BasicCoursesPage = lazy(() => import("../app/components/Courses/BasicCoursesPage"));
const DSAPage = lazy(() => import("../app/components/Courses/DSAPage"));
const RDBMSPage = lazy(() => import("../app/components/Courses/RDBMSPage"));
const CoreJavaPage = lazy(() => import("../app/components/Courses/CoreJavaPage"));
const JavaFullStackPage = lazy(() => import("../app/components/Courses/JavaFullStackPage"));
const PHPFullStackPage = lazy(() => import("../app/components/Courses/PHPFullStackPage"));
const PythonFullStackPage = lazy(() => import("../app/components/Courses/PythonFullStackPage"));
const DotNetFullStackPage = lazy(() => import("../app/components/Courses/DotNetFullStackPage"));
const MEANStackPage = lazy(() => import("../app/components/Courses/MEANStackPage"));
const DataScienceAIPage = lazy(() => import("../app/components/Courses/DataScienceAIPage"));
const DataAnalystPage = lazy(() => import("../app/components/Courses/DataAnalyst"));
const DevopsPage = lazy(() => import("../app/components/Courses/DevopsPage"));
const CyberSecurityPage = lazy(() => import("../app/components/Courses/CyberSecurityPage"));
const SoftwareTestingPage = lazy(() => import("../app/components/Courses/SoftwareTestingPage"));
const DigitalMarketingPage = lazy(() => import("../app/components/Courses/DigitalMarketingPage"));
const UIUXDeveloperPage = lazy(() => import("../app/components/Courses/UIUXDeveloperPage"));
const AndroidPage = lazy(() => import("../app/components/Courses/AndroidPage"));
const AngularPage = lazy(() => import("../app/components/Courses/AngularPage"));
const MERNStackPage = lazy(() => import("../app/components/Courses/MERNStackPage"));
const ReactJSPage = lazy(() => import("../app/components/Courses/ReactJSPage"));
const FlutterPage = lazy(() => import("../app/components/Courses/FlutterPage"));
const CProgrammingPage = lazy(() => import("../app/components/Courses/CProgrammingPage"));
const AdvanceJavaPage = lazy(() => import("../app/components/Courses/AdvanceJavaPage"));
const SalesForceDevelopmentPage = lazy(() => import("../app/components/Courses/SalesForceDevelopmentPage"));
const NashikBranchPage = lazy(() => import("../app/components/Branches/NashikBranch"));
const KolhapurBranchPage = lazy(() => import("../app/components/Branches/KolhapurBranch"));
const Careers = lazy(() => import("../app/components/Careers/Careers"));
const Placement = lazy(() => import("../app/components/Placement/Placement"));
const SectionOurInfo1 = lazy(() => import("../app/sections/company/why-choose-us/section-our-info1"));
const SectionWhyChooseUs1 = lazy(() => import("../app/sections/home/index/section-why-choose-us1"));
const ContactFormPage = lazy(() => import("../app/components/contactForm/ContactFormPage"));
const SyllabusDownload = lazy(() => import("../app/components/syllabus/SyllabusDownload"));
const Events = lazy(() => import("../app/components/Events/Events"));
const QuizPage = lazy(() => import("../app/quiz/QuizPage"));

// Keeps the footer from jumping up while a page chunk loads
const PageFallback = () => <div style={{ minHeight: "70vh" }} aria-busy="true" />;

function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
    <Routes>
      <Route path="/" element={<Home2Page />} />
      <Route path="/index2" element={<Home2Page />} />
      <Route path="/index" element={<Home1Page />} />

      <Route path="/about-us" element={<AboutUsPage />} />
      <Route path="/faq" element={<FAQPage />} />
      <Route path="/gallery" element={<GalleryPage />} />
      <Route path="/icons" element={<IconsPage />} />
      <Route path="/testimonials" element={<TestimonialsPage />} />
      <Route path="/why-choose-us" element={<WhyChooseUsPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/teams" element={<TeamPage />} />

      <Route path="/mission" element={<MissionVisionPage />} />
      <Route path="/services" element={<ServicesPage />} />
      <Route path="/services/detail" element={<ServicesDetailPage />} />

      <Route path="/blogs" element={<BlogGridPage />} />
      <Route path="/contact-us" element={<ContactUsPage />} />
      <Route path="/careers" element={<Careers />} />
      <Route path="/events" element={<Events />} />
      <Route path="/exam" element={<QuizPage />} />
      <Route path="/exam/:quizId" element={<QuizPage />} />
      <Route path="/branches/nashik" element={<NashikBranchPage />} />
      <Route path="/branches/kolhapur" element={<KolhapurBranchPage />} />
      <Route path="/placement" element={<Placement />} />
      <Route path="/sectionOurInfo1" element={<SectionOurInfo1 />} />
      <Route path="/SectionWhyChooseUs1" element={<SectionWhyChooseUs1 />} />

      <Route path="/contact-form" element={<ContactFormPage />} />

      <Route path="/syllabus-download" element={<SyllabusDownload />} />

      {/* COURSES */}
      <Route
        path="/courses/fullstack-development"
        element={<FullStackDevelopmentPage />}
      />
      <Route
        path="/courses/frontend-development"
        element={<FrontendDevelopmentPage />}
      />
      <Route
        path="/courses/mobile-application"
        element={<MoblieApplicationPage />}
      />
      <Route path="/courses/basic-courses" element={<BasicCoursesPage />} />
      <Route path="/courses/data-structure-algorithms" element={<DSAPage />} />
      <Route path="/courses/rdbms-course" element={<RDBMSPage />} />
      <Route path="/courses/core-java-course" element={<CoreJavaPage />} />
      <Route
        path="/courses/java-fullstack-development"
        element={<JavaFullStackPage />}
      />
      <Route
        path="/courses/php-fullstack-development"
        element={<PHPFullStackPage />}
      />
      <Route
        path="/courses/python-fullstack-development"
        element={<PythonFullStackPage />}
      />
      <Route
        path="/courses/dotnet-fullstack-development"
        element={<DotNetFullStackPage />}
      />
      <Route
        path="/courses/mean-fullstack-development"
        element={<MEANStackPage />}
      />
      <Route
        path="/courses/mern-fullstack-development"
        element={<MERNStackPage />}
      />
      <Route path="/courses/data-science-ai" element={<DataScienceAIPage />} />
      <Route path="/courses/data-analyst" element={<DataAnalystPage />} />
      <Route path="/courses/devops" element={<DevopsPage />} />
      <Route path="/courses/cybersecurity" element={<CyberSecurityPage />} />
      <Route
        path="/courses/software-testing"
        element={<SoftwareTestingPage />}
      />
      <Route
        path="/courses/digital-marketing-course"
        element={<DigitalMarketingPage />}
      />
      <Route path="/courses/ui-ux-developer" element={<UIUXDeveloperPage />} />
      <Route path="/courses/android-development" element={<AndroidPage />} />
      <Route path="/courses/angular-development" element={<AngularPage />} />
      <Route path="/courses/reactjs-development" element={<ReactJSPage />} />
      <Route path="/courses/flutter-development" element={<FlutterPage />} />
      <Route
        path="/courses/c-programming-course"
        element={<CProgrammingPage />}
      />
      <Route
        path="/courses/advance-java-course"
        element={<AdvanceJavaPage />}
      />
      <Route
        path="/courses/salesforce-testing"
        element={<SalesForceDevelopmentPage />}
      />
    </Routes>
    </Suspense>
  );
}

export default AppRoutes;
