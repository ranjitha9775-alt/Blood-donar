"use strict";

(() => {
  const sections = [
    { id: "home", label: "Home", href: "/#home" },
    {
      id: "find-blood",
      label: "Find Blood",
      items: [
        ["Search Available Donors", "/login"],
        ["Search by Blood Group", "/login"],
        ["Search by City or Location", "/login"]
      ]
    },
    {
      id: "blood-stocks",
      label: "Blood Stocks",
      items: [
        ["Blood Stock Availability", "/#blood-bank-directory"],
        ["Daily Blood Stock Updates", "/#daily-stock"],
        ["Blood Bank Directory", "/#blood-bank-directory"]
      ]
    },
    {
      id: "donation-camps",
      label: "Donation Camps",
      items: [["View Upcoming Donation Camps", "/#camps"]]
    },
    {
      id: "donor-portal",
      label: "Donor Portal",
      items: [
        ["Donor Registration", "/?register=1"],
        ["Donor Login", "/login?required_role=donor"],
        ["Donor Availability Status", "/donar-dashboard.html"],
        ["Update Availability", "/donar-dashboard.html"]
      ]
    },
    {
      id: "patient-portal",
      label: "Patient Portal",
      items: [
        ["Patient Registration", "/?register=1"],
        ["Patient Login", "/login?required_role=patient"],
        ["Search Results", "/login?required_role=patient"],
        ["Emergency Blood Requests", "/patient-dashboard.html"],
        ["View Donor Responses", "/patient-dashboard.html"]
      ]
    },
    {
      id: "blood-bank-staff",
      label: "Blood Bank Staff",
      items: [
        ["Staff Login", "/login?required_role=blood_bank"],
        ["Request Staff Access", "/blood-bank-staff-access.html"],
        ["Donor Approval Portal", "/blood-bank-donor-approval.html"],
        ["Daily Stock Portal", "/blood-bank-portal.html"],
        ["Staff Review Workspace", "/blood-bank-review.html"]
      ]
    },
    {
      id: "emergency-request",
      label: "Emergency Request",
      items: [
        ["Create Emergency Request", "/patient-dashboard.html"],
        ["View Request Status", "/patient-dashboard.html"]
      ]
    },
    {
      id: "account",
      label: "Account",
      items: [
        ["Login", "/login"],
        ["Register", "/?register=1"]
      ]
    },
    { id: "admin", label: "Admin Dashboard", href: "/admin" },
    { id: "about", label: "About", href: "/#about" },
    { id: "eligibility", label: "Eligibility Portal", href: "/donor-eligibility.html" },
    { id: "daily-stock", label: "Daily Blood Stock", href: "/#daily-stock" },
    { id: "live-donor", label: "Live Donor Checking", href: "/login" }
  ];

  function getActiveSection() {
    const path = window.location.pathname;
    const hash = window.location.hash;
    if (path === "/" || path === "/index.html") {
      if (hash === "#availability") return "find-blood";
      if (hash === "#daily-stock") return "daily-stock";
      if (hash === "#stocks" || hash === "#blood-bank-directory") return "blood-stocks";
      if (hash === "#camps") return "donation-camps";
      if (hash === "#urgent") return "emergency-request";
      if (hash === "#about") return "about";
      return "home";
    }
    if (path === "/login") {
      const requiredRole = new URLSearchParams(window.location.search).get("required_role");
      if (requiredRole === "donor") return "donor-portal";
      if (requiredRole === "patient") return "patient-portal";
      if (requiredRole === "blood_bank") return "blood-bank-staff";
      return "find-blood";
    }
    if (path === "/donar-dashboard.html") return "donor-portal";
    if (path === "/patient-dashboard.html") {
      return new URLSearchParams(window.location.search).has("open")
        ? "emergency-request"
        : "patient-portal";
    }
    if (path === "/donor-eligibility.html") return "eligibility";
    if (path === "/blood-bank-staff-access.html") return "blood-bank-staff";
    if (path === "/blood-bank-portal.html" ||
        path === "/blood-bank-review.html" ||
        path === "/blood-bank-donor-approval.html") return "blood-bank-staff";
    if (path === "/admin") return "admin";
    return "";
  }

  document.querySelectorAll("[data-site-nav]").forEach(nav => {
    const toggle = nav.parentElement.querySelector("[data-site-nav-toggle]");
    if (!toggle) return;

    nav.id = nav.id || "site-navigation";
    toggle.setAttribute("aria-controls", nav.id);

    const backdrop = document.createElement("div");
    backdrop.className = "site-nav-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    document.body.append(backdrop, nav);

    const drawerHeader = document.createElement("div");
    drawerHeader.className = "site-nav-heading";
    const heading = document.createElement("span");
    heading.textContent = "LifeDrop Menu";
    const closeButton = document.createElement("button");
    closeButton.className = "site-nav-close";
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close navigation");
    closeButton.textContent = "✕";
    drawerHeader.append(heading, closeButton);

    const activeSection = getActiveSection();
    const menuContent = document.createDocumentFragment();
    menuContent.append(drawerHeader);

    function makeLink(label, href, active) {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = label;
      if (active) {
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
      }
      return link;
    }

    sections.forEach(section => {
      if (section.href) {
        menuContent.append(makeLink(section.label, section.href, section.id === activeSection));
        return;
      }

      const group = document.createElement("div");
      group.className = "site-nav-group";
      const groupButton = document.createElement("button");
      groupButton.className = "site-nav-group-toggle";
      groupButton.type = "button";
      groupButton.setAttribute("aria-expanded", String(section.id === activeSection));
      const groupLabel = document.createElement("span");
      groupLabel.textContent = section.label;
      const arrow = document.createElement("span");
      arrow.className = "site-nav-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "⌄";
      groupButton.append(groupLabel, arrow);
      if (section.id === activeSection) groupButton.classList.add("active");

      const submenu = document.createElement("div");
      submenu.id = `site-nav-${section.id}-submenu`;
      submenu.className = "site-nav-submenu";
      groupButton.setAttribute("aria-controls", submenu.id);
      submenu.hidden = section.id !== activeSection;
      section.items.forEach(([label, href]) => {
        submenu.append(makeLink(label, href, false));
      });

      groupButton.addEventListener("click", () => {
        const expanded = groupButton.getAttribute("aria-expanded") === "true";
        groupButton.setAttribute("aria-expanded", String(!expanded));
        submenu.hidden = expanded;
      });
      group.append(groupButton, submenu);
      menuContent.append(group);
    });

    const accountGroup = Array.from(menuContent.querySelectorAll(".site-nav-group"))
      .find(group => group.querySelector(".site-nav-group-toggle").textContent.includes("Account"));
    if (accountGroup) {
      const logoutLink = makeLink("Logout", "/login", false);
      logoutLink.dataset.logout = "true";
      logoutLink.hidden = true;
      accountGroup.querySelector(".site-nav-submenu").append(logoutLink);
    }

    nav.replaceChildren(menuContent);

    let previousBodyOverflow = "";
    const setExpanded = expanded => {
      nav.classList.toggle("open", expanded);
      backdrop.classList.toggle("open", expanded);
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-label", expanded ? "Close navigation" : "Open navigation");
      if (expanded) {
        previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        closeButton.focus();
      } else {
        document.body.style.overflow = previousBodyOverflow;
        toggle.focus();
      }
    };

    toggle.addEventListener("click", () => {
      setExpanded(toggle.getAttribute("aria-expanded") !== "true");
    });
    closeButton.addEventListener("click", () => setExpanded(false));
    backdrop.addEventListener("click", () => setExpanded(false));
    nav.addEventListener("click", event => {
      if (event.target.closest("a")) setExpanded(false);
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && nav.classList.contains("open")) setExpanded(false);
    });

    const sessionPath = window.location.pathname === "/admin"
      ? "/api/admin/session"
      : "/api/me";
    fetch(sessionPath, { credentials: "same-origin" })
      .then(async response => {
        if (response.status === 401) return null;
        if (response.status === 503) {
          console.warn("Navigation session status could not be verified (503).");
          return null;
        }
        if (!response.ok) throw new Error(`Session check failed (${response.status}).`);
        return response.json();
      })
      .then(session => {
        const authenticated = session && (session.user || session.admin);
        const logoutLink = nav.querySelector("[data-logout]");
        if (logoutLink && authenticated) {
          logoutLink.hidden = false;
          logoutLink.addEventListener("click", async event => {
            event.preventDefault();
            logoutLink.setAttribute("aria-disabled", "true");
            try {
              const response = await fetch(window.location.pathname === "/admin"
                ? "/api/admin/logout"
                : "/api/logout", {
                method: "POST",
                credentials: "same-origin"
              });
              if (!response.ok) throw new Error(`Logout failed (${response.status}).`);
              window.location.assign("/");
            } catch (error) {
              console.error("Could not log out from the navigation menu:", error);
              logoutLink.removeAttribute("aria-disabled");
            }
          });
        }
      })
      .catch(error => console.error("Could not check the navigation session:", error));
  });
})();
