// script.js

// Wait for the DOM to load
document.addEventListener('DOMContentLoaded', function() {
    // Example: Show an alert when the page loads
    alert('Welcome to the page!');

    // Example: Add a click event to a button with id 'myButton'
    const myButton = document.getElementById('myButton');
    if (myButton) {
        myButton.addEventListener('click', function() {
            alert('Button clicked!');
        });
    }

    // Example: Change the text of an element with id 'myText'
    const myText = document.getElementById('myText');
    if (myText) {
        myText.textContent = 'Text updated by JavaScript!';
    }
});

