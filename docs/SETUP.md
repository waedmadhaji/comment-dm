# Set up Comment DM

Everything happens in your browser. No terminal, no installing.

You will set up three things:

1. **Supabase** (free plan): stores your replies and checks Instagram once a minute.
2. **A Meta app**: gives Supabase permission to read comments and send DMs.
3. **The control page** (`web/index.html`): where you write your replies.

## Before you start

- An Instagram **Business** or **Creator** account (switch in the Instagram app's settings).
- A Meta **business portfolio** that contains that account. A linked Facebook Page is recommended.
- A Facebook account that can register at [developers.facebook.com](https://developers.facebook.com) (it asks for a phone number).
- Download this project (green **Code** button, then **Download ZIP**) and unzip it.

Menus at Supabase and Meta change often. If a button has moved, look for the same words nearby.

---

## Part 1: Supabase

### 1. Create a project
Sign up at [supabase.com](https://supabase.com) and create a new project.

### 2. Get your Instagram account ID
In [Meta Business settings](https://business.facebook.com/settings), open **Instagram accounts** and click your account. Copy the number next to **ID**.

![Where to find the Instagram account ID](images/instagram-id.png)

### 3. Run the setup file
1. In Supabase, open **SQL Editor** and start a new query.
2. Open `supabase/setup.sql` in any text editor, copy everything and paste it in.
3. Replace the three values at the top: your project URL (the **Connect** button shows it), your email, and the Instagram ID.
4. Click **Run**.

Run it once. If you forget to replace a value, it stops and tells you.

### 4. Add the function
1. Open **Edge Functions**, click **Deploy a new function**, then **Via Editor**.

![Deploy a new function, Via Editor](images/deploy-function.png)

2. Name it exactly `comment-dm`.
3. Delete the example code and paste in all of `supabase/functions/comment-dm/index.ts`.
4. Click **Deploy**.
5. Open the function's **Settings** tab, switch **Verify JWT** off and save.

![Verify JWT switched off](images/jwt-off.png)

The function is still protected: it only answers requests carrying a random secret that `setup.sql` created.

### 5. Create your login
1. **Authentication > Users > Add user > Create new user.** Use the same email as in step 3, choose a password, and tick **Auto Confirm User**.
2. **Authentication > Sign In / Providers:** switch **Allow new users to sign up** **off** and save. The picture shows it still on.

![Turn this switch off](images/signups.png)

---

## Part 2: Meta

### 6. Create the app
1. Go to [developers.facebook.com/apps](https://developers.facebook.com/apps) and create an app.
2. Choose the **Instagram** use case and connect your business portfolio.

### 7. Add three permissions
Open **Use cases > Customize > Permissions and features**. Click **Add** next to:

- `instagram_basic`
- `instagram_manage_comments`
- `instagram_manage_messages`

Pick these exact names, **not** the ones starting with `instagram_business_`. Each should then say *Ready for testing*.

![An added permission](images/permissions.png)

### 8. Create a system user
This is a "robot user" of your business whose key does not expire.

1. In Business settings, open **Users > System users** and add one (role: Employee).
2. Assign it two assets: your **Instagram account** (messages and community interactions) and your **app** (develop app).

![A system user with its assets](images/system-user.png)

*(The screenshot is in German. "Token generieren" means "Generate token".)*

### 9. Generate the token and save it
1. On the system user, click **Generate token**, choose your app, set expiry to **Never**, and tick the three permissions from step 7.
2. Copy the token. Meta shows it only once.
3. In Supabase, open **Edge Functions > Secrets**. Name: `IG_TOKEN`. Value: the token. Click **Save**.

![Adding the secret](images/add-secret.png)

**The token is a password to your Instagram account.** Don't send it to anyone, paste it into a chat, or commit it to Git. If it leaks, click **Revoke tokens** on the system user and make a new one.

---

## Part 3: Your first reply

### 10. Open the control page
Double-click `web/index.html`. Enter your project URL, your **publishable** key (under **Connect**, or **Project Settings > API Keys**; never the secret key), email and password.

![Sign-in screen](images/sign-in.png)

### 11. Write a reply and test it
1. Click **New reply**, choose a word or emoji, paste your post link, write the DM and save.
2. From a **second account**, one with no role on your app, comment that word on the post.
3. Within about a minute the DM arrives and the page shows it under **Sent**.

![The control page](images/replies.png)

If you use another tool such as ManyChat on the same post, switch it off, or people get two DMs.

---

## If something doesn't work

| What you see | What to check |
|---|---|
| Page says Instagram isn't connected | The secret is named exactly `IG_TOKEN`, and the function is named `comment-dm`. Wait a minute. |
| Nothing happens, no last check time | Verify JWT is off (step 4). The project URL in `setup.sql` is correct. |
| Sign-in works but you can't save | The email in `setup.sql` matches your login exactly. |
| Permission missing when generating the token | Add it to the app first (step 7). |
| Comments are read but DMs fail | In the Instagram app, look under message settings for **Allow access to messages**. Check the token has all three permissions. |
| Works for you but not for others | Meta may require App Review (Advanced Access) for your app. |

## Good to know

- One private reply per comment, only within 7 days of the comment.
- Replies to DMs must go out within 24 hours of the person's message.
- Buttons in DMs may not show on Instagram's website; they work in the app.
- Supabase can pause free projects it considers inactive. If replies stop, check your dashboard.
