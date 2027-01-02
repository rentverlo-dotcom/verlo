import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir:'./tests/qa',testMatch:'owner-media-hotfix.spec.ts',
  workers:1,timeout:60000,
  webServer:{command:'./node_modules/.bin/next dev --hostname 127.0.0.1 --port 3099',url:'http://127.0.0.1:3099/propietarios',timeout:120000,reuseExistingServer:false,env:{NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_ANON_KEY:'qa-only',SUPABASE_SERVICE_ROLE_KEY:'qa-only'}},
  use:{baseURL:'http://127.0.0.1:3099',browserName:'chromium',launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']},serviceWorkers:'block',screenshot:'only-on-failure'}
})
