import { refreshBrand } from "./hooks/branding";
import { createRoot } from "react-dom/client";
import { setup } from "./mobile";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Provider from "./store/Provider";
import { useAuth } from "./hooks/useAuth";
import AccountForm from "./features/auth/AccountForm";
import ProtectedRoute from "./routes/ProtectedRoute";
import Shell from "./components/layout/Shell";
const Teaching = lazy(() => import("./features/teaching/Teaching"));
import { lazy, Suspense } from "react";
const Services = lazy(() => import("./pages/Services"));
const Exams = lazy(() => import("./features/exams/Exams"));
const Campus = lazy(() => import("./features/campus/Campus"));
const Family = lazy(() => import("./features/family/Family"));
const Careers = lazy(() => import("./features/careers/Careers"));
const Desk = lazy(() => import("./features/desk/Desk"));
const Support = lazy(() => import("./features/support/Support"));
const Registry = lazy(() => import("./features/registry/Registry"));
const Institution = lazy(() => import("./features/institution/Institution"));
const PublicOffice = lazy(() => import("./features/registry/PublicOffice"));
import { teachingMenu } from "./features/teaching/data";
const Directory = lazy(() => import("./features/registrar/Directory"));
import { registry } from "./features/registrar/resources";
const Inbox = lazy(() => import("./features/inbox/Inbox"));
const workspacePage = (name) =>
  lazy(async () => ({ default: (await import("./pages/Workspace"))[name] }));
const Dashboard = workspacePage("Dashboard"),
  Profile = workspacePage("Profile"),
  Access = workspacePage("Access"),
  SettingsPage = workspacePage("SettingsPage"),
  DocumentsPage = workspacePage("DocumentsPage");
import "./styles.css";
import "./interface.css";
import "./tokens.css";
const Operations = lazy(() => import("./features/operations/Operations"));
import { opsMenu } from "./features/operations/menu";
const Administration = lazy(() => import("./features/academics/Administration"));
const Performance = lazy(() => import("./features/academics/Performance"));
// The portal uses short, static routes. Bound incoming paths before mounting Router v6.
const platformHost = import.meta.env.VITE_PLATFORM_ORIGIN === location.origin;
const platformPath = location.pathname === "/platform";
const Platform = lazy(() => import("./pages/Platform"));
if (!platformHost && !platformPath) {
  if (import.meta.env.MODE !== "synthetic") setup();
  refreshBrand();
}
if (location.pathname === "/desk" && /^#[\w-]{32}$/.test(location.hash)) {
  sessionStorage.setItem("deskScan", location.hash.slice(1));
  history.replaceState(null, "", "/desk");
}
if (window.location.pathname.length > 512) {
  window.history.replaceState(null, "", "/");
}
function App() {
  const { user } = useAuth();
  return (
    <Routes>
      {["login", "forgot-password", "reset-password"].map((mode) => (
        <Route
          key={mode}
          path={"/" + mode}
          element={
            user && mode !== "reset-password" ? (
              <Navigate to="/" replace />
            ) : (
              <AccountForm mode={mode} key={mode} />
            )
          }
        />
      ))}
      <Route element={<ProtectedRoute allowTemporary />}>
        <Route
          path="/change-password"
          element={<AccountForm key="change" mode="change-password" />}
        />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<Shell />}>
          <Route
            index
            element={
              sessionStorage.getItem("deskScan") && user?.permissions?.desk ? (
                <Navigate to="/desk" replace />
              ) : (
                <Dashboard />
              )
            }
          />
          <Route element={<ProtectedRoute resource="notices" />}>
            <Route path="/inbox" element={<Inbox />} />
          </Route>
          <Route element={<ProtectedRoute resource="institution" />}>
            <Route
              path="/institution"
              element={
                <Suspense fallback={<p>Opening institution…</p>}>
                  <Institution />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="registry" />}>
            <Route
              path="/registry"
              element={
                <Suspense fallback={<p>Opening records…</p>}>
                  <Registry />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="support" />}>
            <Route
              path="/support"
              element={
                <Suspense fallback={<p>Opening student support…</p>}>
                  <Support />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="services" />}>
            <Route
              path="/services"
              element={
                <Suspense fallback={<p>Opening requests…</p>}>
                  <Services />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="desk" />}>
            <Route
              path="/desk"
              element={
                <Suspense fallback={<p>Opening academic desk…</p>}>
                  <Desk />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="careers" />}>
            <Route
              path="/careers"
              element={
                <Suspense fallback={<p>Loading careers…</p>}>
                  <Careers />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="family" />}>
            <Route
              path="/family"
              element={
                <Suspense fallback={<p>Loading family portal…</p>}>
                  <Family />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="campus" />}>
            <Route
              path="/campus"
              element={
                <Suspense fallback={<p>Loading campus services…</p>}>
                  <Campus />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute resource="exams" />}>
            <Route
              path="/exams"
              element={
                <Suspense fallback={<p>Loading exams…</p>}>
                  <Exams />
                </Suspense>
              }
            />
          </Route>
          <Route element={<ProtectedRoute roles={["student"]} resource="documents" />}>
            <Route path="documents" element={<DocumentsPage />} />
          </Route>
          <Route element={<ProtectedRoute resource="performance" />}>
            <Route path="/performance" element={<Performance />} />
          </Route>
          <Route element={<ProtectedRoute resource="insights" roles={["student"]} />}>
            <Route path="/insights" element={<Performance />} />
          </Route>
          <Route element={<ProtectedRoute resource="administration" />}>
            <Route path="/administration" element={<Administration />} />
          </Route>
          {opsMenu.map(([path, , , resource]) => (
            <Route key={resource} element={<ProtectedRoute resource={resource} />}>
              <Route path={path} element={<Operations kind={resource} key={resource} />} />
            </Route>
          ))}
          {teachingMenu.map(([path, , , resource]) => (
            <Route key={path} element={<ProtectedRoute resource={resource} />}>
              <Route path={path} element={<Teaching key={resource} kind={resource} />} />
            </Route>
          ))}
          <Route path="/profile" element={<Profile />} />
          <Route path="/access" element={<Access />} />
          {Object.keys(registry).map((resource) => (
            <Route key={resource} element={<ProtectedRoute resource={resource} />}>
              <Route
                path={"/" + resource}
                element={<Directory key={resource} resource={resource} />}
              />
            </Route>
          ))}
          <Route element={<ProtectedRoute roles={["super_admin"]} resource="settings" />}>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    {platformHost || platformPath ? (
      <Suspense fallback={<p>Opening platform…</p>}>
        <Platform />
      </Suspense>
    ) : (
      <Routes>
        {["/admissions", "/verify"].map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <Suspense fallback={<p>Opening portal…</p>}>
                <PublicOffice key={path} verify={path === "/verify"} />
              </Suspense>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <Provider>
              <App />
            </Provider>
          }
        />
      </Routes>
    )}
  </BrowserRouter>,
);
