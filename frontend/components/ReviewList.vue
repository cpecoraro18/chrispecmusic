<template>
  <div class="container">
    <!-- A grid on wide screens. On phones it swipes, so all six are there
         without six stacked quotes to scroll past. -->
    <SwipeRow :cols="3" :dots="reviews.length" class="reviews">
      <li v-for="(review, index) in reviews" :key="review.name + index">
        <figure class="review-item mb-0">
          <blockquote class="review-text">{{ review.review }}</blockquote>
          <figcaption class="review-author">
            <a :href="FIVERR_PROFILE" target="_blank" rel="noopener">{{ review.name }}</a>
            <span>Fiverr client</span>
          </figcaption>
        </figure>
      </li>
    </SwipeRow>
  </div>
</template>

<script setup>
import { reviews, FIVERR_PROFILE } from '~/data/reviews';
</script>

<style scoped>
.reviews {
  --swipe-item: min(82%, 21rem);
}

.reviews :deep(.swipe-list) {
  row-gap: 1rem;
}

.review-item {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1.25rem;
  height: 100%;
  padding: 1.25rem;
  background-color: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
}

.review-text {
  margin: 0;
  font-size: 1rem;
  line-height: 1.6;
}

.review-author {
  font-size: 0.9rem;
  line-height: 1.4;
  color: var(--fg-soft);
}

.review-author a {
  display: block;
  font-weight: 600;
  text-decoration: none;
}

.review-author a:hover {
  text-decoration: underline;
}
</style>
