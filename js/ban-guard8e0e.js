/* TEMP: ban system disabled. Clears sticky local lockouts. */
(function () {
  try {
    localStorage.removeItem("mlp_dev_ban");
  } catch (e) {}
  try {
    sessionStorage.removeItem("mlp_dev_ban");
  } catch (e) {}
})();
