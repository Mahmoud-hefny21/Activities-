// "Share to story" panel (React port of story-share-panel.js). Clubs share already-published
// posts/events/booths/sponsors (no new approval); MIU Events can also upload photos/videos as an
// MIU Hub story, or share an MIU Hub post. Layouts come from story-layout-editor.js (in the page Head).
// The list collapses after 5 items through shared.js ([data-collapse-after]).
import { useEffect, useState } from 'react';
import { api, timeAgo } from '../../lib/helpers.js';
import { image } from './public-content.jsx';

const request = (url, options) =>
  api(url, { headers: { 'Content-Type': 'application/json' }, ...options }, 'Stories are temporarily unavailable.');
const plural = count => `${count} photo${count === 1 ? '' : 's'} / video${count === 1 ? '' : 's'}`;

// The club panel is a div.panel; the MIU Events dashboard passes its own tag and classes.
export function StorySharePanel({ mode = 'club', as: Tag = 'div', className = 'panel story-share-panel', enabled = true }) {
  const base = mode === 'miu' ? '/api/miu-events/stories' : '/api/club/stories';
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState('');

  const load = async () => {
    try {
      setData({ canPost: mode === 'club', ...(await request(base)) });
    } catch (error) {
      setData(null);
      setStatus(error.message);
    }
    setConfirming('');
    setBusy('');
  };
  useEffect(() => {
    if (enabled) void load();
  }, [enabled]);

  async function run(key, task) {
    try {
      await task();
    } catch (error) {
      setStatus(error.message);
      setBusy(current => (current === key ? '' : current));
    }
  }
  const share = (item, index) =>
    run('share' + index, async () => {
      const payload = mode === 'miu' ? { shareId: item?.id } : { collection: item?.collection, index: item?.index };
      window.MiuStoryLayoutEditor.open(item, data.author || '', async layout => {
        const result = await request(mode === 'miu' ? base : `${base}/share`, {
          method: 'POST',
          body: JSON.stringify({ ...payload, layout })
        });
        if (!Number.isSafeInteger(result?.story?.id) || result.story.id < 1) throw new Error('Could not confirm the story was posted.');
        await load();
        setStatus('Shared to your story.');
      });
    });
  const removeStory = id =>
    run('remove' + id, async () => {
      if (confirming !== id) {
        setConfirming(id);
        return;
      }
      setBusy('remove' + id);
      const result = await request(`${base}/${id}`, { method: 'DELETE' });
      if (result?.deleted !== true) throw new Error('Could not confirm the story was removed.');
      await load();
      setStatus('Story removed.');
    });
  const upload = () =>
    run('upload', async () => {
      const files = [...document.getElementById('storyMediaInput').files].slice(0, 10);
      if (!files.length) {
        setStatus('Choose at least one photo or video.');
        return;
      }
      setBusy('upload');
      const media = [];
      for (const [step, file] of files.entries()) {
        setStatus(`Uploading ${step + 1} of ${files.length}…`);
        const video = ['video/mp4', 'video/webm'].includes(file.type);
        const uploaded = video ? await window.uploadFeedVideo(file) : await window.uploadImageToCloudinary(file, 'feed');
        media.push(video ? { url: uploaded.url, publicId: uploaded.publicId } : { url: uploaded.url });
      }
      const result = await request(base, {
        method: 'POST',
        body: JSON.stringify({ media, caption: document.getElementById('storyCaptionInput').value })
      });
      if (!Number.isSafeInteger(result?.story?.id) || result.story.id < 1) throw new Error('Could not confirm the story was posted.');
      await load();
      setStatus('Posted to the MIU story.');
    });

  // In the MIU dashboard this is a whole section, so a failure is said there; in a form it stays out of the way.
  if (!data)
    return (
      <Tag className={className} data-story-share={mode} hidden={mode !== 'miu' || !status}>
        {status}
      </Tag>
    );
  return (
    <Tag className={className} data-story-share={mode}>
      <header className="story-share-heading">
        <h2>Stories</h2>
        <p>Visible for 24 hours</p>
      </header>
      <section className="story-share-section">
        <h3>On your story now</h3>
        <ul className="story-share-list">
          {data.stories.length ? (
            data.stories.map(story => (
              <li key={story.id} className="story-share-live">
                <span>{story.share ? `${story.share.kind}: ${story.share.title}` : plural(story.mediaCount)}</span>
                <small>{`${timeAgo(story.publishedAt)} · disappears after 24 h`}</small>
                {(mode === 'miu' || story.removable) && (
                  <button
                    type="button"
                    className="secondary-btn"
                    data-story-remove={story.id}
                    disabled={busy === 'remove' + story.id}
                    onClick={() => removeStory(story.id)}
                  >
                    {confirming === story.id ? 'Press again to remove' : 'Remove'}
                  </button>
                )}
              </li>
            ))
          ) : (
            <li className="story-share-empty">Nothing on your story right now.</li>
          )}
        </ul>
      </section>
      {mode === 'miu' && data.canPost && (
        <section className="story-share-section">
          <h3>New MIU story</h3>
          <div className="story-share-upload">
            <label>
              Photos or videos <small>Up to 10 files</small>
              <input id="storyMediaInput" type="file" multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" />
            </label>
            <label>
              Caption <small>Optional</small>
              <input id="storyCaptionInput" maxLength="140" placeholder="Write a caption" />
            </label>
          </div>
          <button type="button" className="primary-btn" data-story-upload="" disabled={busy === 'upload'} onClick={upload}>
            Post to story
          </button>
        </section>
      )}
      <section className="story-share-section">
        <details className="story-share-collapse">
          <summary>
            <span className="story-share-collapse-title">
              <h3>{mode === 'miu' ? 'Share an MIU Hub post' : 'Share published content'}</h3>
              <span className="story-share-count">{data.shareable.length}</span>
            </span>
          </summary>
          <ul className="story-share-list" data-collapse-after="5">
            {data.shareable.length ? (
              data.shareable.map((item, index) => (
                <li key={index} className="story-share-item">
                  {item.image ? (
                    <img src={image(item.image, 160)} alt="" loading="lazy" />
                  ) : (
                    <i className="story-share-thumb" aria-hidden="true"></i>
                  )}
                  <span>
                    <strong>{item.title}</strong>
                    <small>
                      {item.kind}
                      {item.date ? ' · ' + item.date : ''}
                    </small>
                  </span>
                  {data.canPost && (
                    <button type="button" className="secondary-btn" data-story-share-item={index} onClick={() => share(item, index)}>
                      Share to story
                    </button>
                  )}
                </li>
              ))
            ) : (
              <li className="story-share-empty">Nothing published yet.</li>
            )}
          </ul>
        </details>
      </section>
      <p data-story-status="" role="status">
        {status}
      </p>
    </Tag>
  );
}
