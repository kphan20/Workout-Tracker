'use strict';
function createRepbookStorage(){
 const name=PWA.storageKey('repbook');
 return repbookDatabase({
  name,
  database:PWA.storage.indexedDB(name,repbookSchema),
  legacy:PWA.storage.local()
 });
}
window.repbookStorage = createRepbookStorage();
PWA.install('./sw.js').catch(() => PWA.toast('Offline installation unavailable'));
